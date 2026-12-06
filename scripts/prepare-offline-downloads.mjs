// For users who open the Git checkout directly over file://. HTTP serves the MP4s directly.
import {readdir,readFile,mkdir,writeFile} from 'node:fs/promises';
const folder=new URL('../成片与分镜/',import.meta.url),media=new URL('media/',folder),output=new URL('offline/',folder);
await mkdir(output,{recursive:true});
const files=(await readdir(media)).filter(n=>/^\d\d-(amazon|tiktok)\.mp4$/i.test(n)).sort();
if(files.length!==52)throw Error('Expected 52 product films');
for(const name of files){
  const data=await readFile(new URL(name,media));
  await writeFile(new URL(name+'.js',output),'window.FCvisual('+JSON.stringify(name)+','+JSON.stringify(data.toString('base64'))+');');
}
console.log('52 个本地下载文件已就绪。');
