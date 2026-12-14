// Editorial shot titles for these exact archived cuts. A recut falls back to its own titles.
(() => {
  const names={
    a60cff0b1604ead390712c74bc54c71bdb5c52eb657b64cbad7d9d662fbbd176:[
      ['洗手台场景','At the sink'],['包身全貌','Full view'],['拉开袋口','Unzipping'],['主仓容量','Main compartment'],
      ['内部网袋','Mesh pockets'],['分装小瓶','Travel bottles'],['前袋收纳','Front pocket'],['握住提手','Side handle'],
      ['提起包身','Lifting the bag'],['放入行李箱','Packing'],['品牌片尾','Brand close']
    ],
    '7f16dec302ead20333abfec0611958bd085ecc04c4f3a9a8d562c4fe2ea07022':[
      ['放入行李箱','Packing'],['拉开袋口','Unzipping'],['主仓容量','Main compartment'],['内部网袋','Mesh pockets'],
      ['分装小瓶','Travel bottles'],['前袋收纳','Front pocket'],['握住提手','Side handle'],['提起包身','Lifting the bag'],
      ['洗手台场景','At the sink'],['品牌片尾','Brand close']
    ]
  }
  window.FCFilmReview.title=(film,s,i,t)=>{
    const alias=names[film.sha256]?.[i]
    if(alias)return t(...alias)
    if(s.kind==='logo'||/标志片尾/.test(s.title))return t('品牌片尾','Brand close')
    const brief=String(s.caption||'').split('\n').filter(Boolean).at(-1)
    const name=s.title&&!/^(商品图|同款视频|通用演示|卖家产品示意|示意画面|同系列异色演示|相似款演示|镜头 ?\d+)$/.test(s.title)?s.title:null
    const first=s.action?.split(/[。，；\n]/)[0]
    return name || t(first||'商品展示',brief||'Product view')
  }
})()
