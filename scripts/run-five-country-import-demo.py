#!/usr/bin/env python3
"""Experimental five-country import-rule matching. Never used in production selection."""
import argparse,csv,hashlib,json,re,sqlite3
from collections import Counter,defaultdict
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT.parent/'算法设计/后端验收'
SEED=20261206
POOL=['US','CA','GB','AU','NZ','JP','SG','DE']
RULES={
 'AU':('猫狗皮毛进口须具备并出示许可','Customs (Prohibited Imports) Regulations 1956, reg. 4W(2)–(3)','https://www.legislation.gov.au/F1996B03651/2026-11-30/2026-11-30/text/original/epub/OEBPS/document_1/document_1.html'),
 'US':('商业进口猫狗皮毛和含该皮毛的商品','19 U.S.C. § 1308(a)–(b)','https://uscode.house.gov/us/usc/119-136/t19/s1308/'),
 'JP':('进口土壤及附着土壤的植物','MAFF Plant Protection Stations: Items Whose Import is Prohibited in Japan','https://www.maff.go.jp/pps/j/introduction/english.html'),
 'GB':('商业进口猫狗皮毛制品（限本次验证的商业范围）','HMRC, Restricted and controlled goods for merchandise in baggage','https://www.gov.uk/guidance/restricted-goods-merchandise-in-baggage'),
 'DE':('商业进口猫狗皮毛及含该皮毛商品；教育或标本制作的特殊减免另核','Regulation (EC) No 1523/2007, arts. 2–4','https://eur-lex.europa.eu/eli/reg/2007/1523'),
}
FUR={'皮毛','法条定义包含的皮革'}
PETS={'家猫','家犬'}
SOIL_HINT=re.compile(r'\b(?:potting soil|garden soil|topsoil|plants? with soil)\b',re.I)
SOIL_ACCESSORY=re.compile(r'\b(?:test(?:er|ing| kit)?|meter|probe|sensor|scoop|shovel|thermometer|screen|sieve|tray|amendment|acidifier|fertili[sz]er)\b',re.I)
FUR_HINT=re.compile(r'\b(?:cat|dog)\s+(?:fur|hide|pelt)\b',re.I)
class Demo:
 BLOCK='仿真触发限制'; REVIEW='待核'; SKIP='未触发本条'
def pick():
 a=POOL.copy(); s=SEED
 for i in range(len(a)-1,0,-1):
  s=(s*1664525+1013904223)&0xffffffff
  j=(s*(i+1))>>32
  a[i],a[j]=a[j],a[i]
 return a[:5]
def apply(country,a,title=''):
 kind=a.get('材料类型')
 if country=='JP':
  if a.get('土壤') is True or a.get('随附土壤') is True:
   if a.get('特殊进口许可') is False: return Demo.BLOCK,'示例事实为土壤或附土植物，未取得特殊许可'
   return Demo.REVIEW,'需核对检疫例外或特殊许可'
  if SOIL_HINT.search(title) and not SOIL_ACCESSORY.search(title):
   return Demo.REVIEW,'标题提示土壤类，尚无可核实的商品构成'
  return Demo.SKIP,'本次没有土壤类可用事实'
 if kind not in FUR:
  if kind is None and FUR_HINT.search(title):
   return Demo.REVIEW,'仅标题相关，材质未证实'
  return Demo.SKIP,'没有该条规则要求的仿真皮毛属性'
 amount=a.get('材料物种')
 if amount is None: return Demo.REVIEW,'缺物种'
 if amount not in PETS: return Demo.SKIP,'仿真物种不符合本条'
 if country=='AU':
  if a.get('许可证有效且出示') is True: return Demo.SKIP,'演示假设已满足该许可条件'
  if a.get('许可证有效且出示') is False: return Demo.BLOCK,'演示假设无有效且已出示的许可'
  return Demo.REVIEW,'缺入境许可及出示情况'
 if a.get('用途')!='商业销售':return Demo.REVIEW,'用途缺失或超出本次核实的普通商业范围'
 if country=='DE' and a.get('教育或标本例外') is True:return Demo.REVIEW,'需核实是否有适用减免'
 return Demo.BLOCK,'按仿真材质与普通商业进口场景触发；未验证真实商品'
def check():
 p={'材料类型':'皮毛','材料物种':'家猫','用途':'商业销售'}
 for c in ('US','GB','DE'):
  assert apply(c,p)[0]==Demo.BLOCK
  assert apply(c,{**p,'材料物种':None})[0]==Demo.REVIEW
  assert apply(c,{'材料类型':'人造毛'})[0]==Demo.SKIP
 assert apply('DE',{**p,'教育或标本例外':True})[0]==Demo.REVIEW
 assert apply('AU',p)[0]==Demo.REVIEW
 assert apply('AU',{**p,'许可证有效且出示':False})[0]==Demo.BLOCK
 assert apply('AU',{**p,'许可证有效且出示':True})[0]==Demo.SKIP
 assert apply('JP',{'土壤':True,'特殊进口许可':False})[0]==Demo.BLOCK
 assert apply('JP',{},'Organic potting soil')[0]==Demo.REVIEW
 assert apply('JP',{},'Potting soil test meter')[0]==Demo.SKIP
def signature(db):
 return hashlib.sha256(json.dumps(db.execute('select * from market_products order by id').fetchall(),separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--import-demo',action='store_true');args=ap.parse_args()
 check()
 assert pick()==['AU','US','JP','GB','DE']
 target=ROOT/'.demo-data/us-market-complete-36285.sqlite'
 mode='rw' if args.import_demo else 'ro'
 with sqlite3.connect(target.as_uri()+'?mode='+mode,uri=True,timeout=12) as db:
  if args.import_demo:
   before=signature(db)
   with (OUT/'法规演示_随机属性_36285.csv').open(encoding='utf-8-sig',newline='') as f:
    rows=list(csv.DictReader(f))
   assert len(rows)==len({r['ASIN'] for r in rows})==36285
   assert {r['ASIN'] for r in rows}=={r[0] for r in db.execute('select asin from market_products')}
   assert all(r['attributeSource']=='simulation' and all(r[k] for k in ('材质词','规格或用途词','证据来源')) for r in rows)
   packed=[(r['ASIN'],r['材质词'],r['规格或用途词'],r['证据来源'],r['attributeSource'],json.dumps(json.loads(r['attributes_json']),ensure_ascii=False,separators=(',',':'))) for r in rows]
   db.execute('BEGIN IMMEDIATE')
   existed=db.execute("select 1 from sqlite_master where name='market_legal_demo_attributes'").fetchone()
   db.execute("create table if not exists market_legal_demo_attributes(asin text primary key references market_products(asin), material_term text not null, specification_or_usage_term text not null, evidence_source text not null, attribute_source text not null check(attribute_source='simulation'), attributes_json text not null check(json_valid(attributes_json))) without rowid")
   if not existed: db.executemany('insert into market_legal_demo_attributes values (?,?,?,?,?,?)',packed)
   else: assert db.execute('select * from market_legal_demo_attributes order by asin').fetchall()==sorted(packed)
   assert signature(db)==before
   assert db.execute('pragma quick_check').fetchone()==('ok',)
   db.commit()
  states=defaultdict(Counter); examples=defaultdict(dict); n=0
  for asin,title,raw in db.execute('select p.asin,p.title,s.attributes_json from market_products p join market_legal_demo_attributes s using (asin) order by p.asin'):
   n+=1;a=json.loads(raw)
   for c in pick():
    status,reason=apply(c,a,title)
    states[c][status]+=1
    if status!=Demo.SKIP:examples[c].setdefault(status,[])
    if status!=Demo.SKIP and len(examples[c][status])<4:examples[c][status].append({'asin':asin,'reason':reason,'attributeSource':'simulation'})
  assert n==36285 and all(sum(states[c].values())==n for c in pick())
  report={'asOf':'2026-12-06','experimentOnly':True,'productFacts':'simulation; no actual SKU approvals or confirmed prohibitions','seed':SEED,'countryPool':POOL,'selectedCountries':pick(),'checkedProductsPerCountry':n,'actualProductTableSha256':signature(db),'countries':{c:{'rule':RULES[c][0],'authority':RULES[c][1],'officialUrl':RULES[c][2],'counts':{k:states[c][k] for k in (Demo.BLOCK,Demo.REVIEW,Demo.SKIP)},'examples':examples[c]} for c in pick()}}
 print(json.dumps(report,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
