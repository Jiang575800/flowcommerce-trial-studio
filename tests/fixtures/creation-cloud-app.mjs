import assert from 'node:assert/strict'

// Match the Node SDK: transaction get returns a single document, ordinary get
// returns an array. Transactions publish all rows at once or none on exception.
export function backend(){
  const rows=new Map(),files=new Map()
  let chain=Promise.resolve()
  function table(map,tx=false){
    return {collection(name){
      assert.equal(name,'fc_creation')
      return {
        doc(id){
          assert(id.length<=32)
          return {
            async get(){
              const item=map.get(id)
              return {data:tx?item||null:item?[item]:[]}
            },
            async set(value){
              assert(tx)
              if(app.fail?.(value))throw Error('Write interrupted')
              map.set(id,{...structuredClone(value),_id:id})
              return {updated:1}
            }
          }
        },
        where({seq}){
          let size
          return {
            orderBy(key,dir){assert.equal(key,'seq');assert.equal(dir,'asc');return this},
            limit(n){size=n;return this},
            async get(){return {data:[...map.values()].filter(v=>v.seq>seq.gt).sort((a,b)=>a.seq-b.seq).slice(0,size)}}
          }
        }
      }
    }}
  }
  const db={...table(rows),command:{gt:gt=>({gt})},runTransaction(fn){
    const task=chain.then(async()=>{
      const stage=new Map(rows)
      const result=await fn(table(stage,true))
      rows.clear()
      for(const [k,v] of stage)rows.set(k,v)
      return result
    })
    chain=task.catch(()=>{})
    return task
  }}
  const app={rows,files,database:()=>db,
    async uploadFile({cloudPath,fileContent,headers}){
      if(cloudPath.endsWith('.jpg'))assert.equal(headers['Content-Type'],'image/jpeg')
      const fileID='cloud://test/'+cloudPath
      files.set(fileID,Buffer.from(fileContent))
      return {fileID}
    },
    async downloadFile({fileID}){return {fileContent:files.get(fileID)}},
    async getTempFileURL({fileList}){
      return {fileList:fileList.map(f=>({fileid:f.fileID,code:'SUCCESS',max_age:f.maxAge,download_url:'https://test.tcloudbase.com/image.jpg?mock-lease=123456789'}))}
    },
    async deleteFile({fileList}){
      return {fileList:fileList.map(fileID=>{files.delete(fileID);return {fileID,code:'SUCCESS'}})}
    }
  }
  return app
}
