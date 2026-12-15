// Collects every interface phrase from the code into messages/en.json, the catalogue Hindi and Kannada are checked against.
// Phrases are found in t("…"), rich("…"), tn(count, "…", "…") and msg("…") calls, and in the error messages the server
// and the shared rules send to employees. Run: node scripts/extract-messages.mjs   (add --check to fail when out of date,
// or --review to write docs/translations-review.csv for native speakers to check the Hindi and Kannada drafts)
import {readFileSync,readdirSync,writeFileSync,statSync} from 'node:fs';
import {join,relative} from 'node:path';

const root=new URL('..',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1');
const folders=['app','hooks','lib','server','components'];
const quoted='"((?:[^"\\\\]|\\\\.)*)"';
const patterns=[
 {kind:'text',re:new RegExp(String.raw`(?<![\w.])(?:t|rich|msg)\(\s*`+quoted,'g')},
 {kind:'text',re:/(?<![\w.])(?:t|rich|msg)\(\s*'((?:[^'\\]|\\.)*)'/g,single:true},
 {kind:'plural',re:new RegExp(String.raw`(?<![\w.])tn\((?:[^,"()]|\([^()]*\))+,\s*`+quoted+String.raw`\s*,\s*`+quoted,'g')},
 // Status and error messages set in state or reported by the readers; screens show them through t().
 {kind:'text',re:new RegExp(String.raw`\b(?:set[A-Z]\w*|onError|onNotice)\(\s*"([A-Z](?:[^"\\]|\\.)*)"\s*[,)]`,'g')},
 // Sentences chosen in a ternary (cond?"…":"…"), which are how most screens pick a message.
 {kind:'text',re:/[?:]\s*"([A-Z][^"\\\n]*[.!?…])"/g},
 {kind:'text',re:/\bnew (?:Error|ApiError)\(\s*(?:\d+\s*,\s*)?"([A-Z](?:[^"\\]|\\.)*)"/g},
 // Messages employees can see that come from the server or from the shared rules.
 {kind:'text',re:/\bfail\(\s*\d{3}\s*,\s*'((?:[^'\\]|\\.)*)'\s*\)/g,single:true},
 {kind:'text',re:/\bthrow new Error\(\s*'((?:[^'\\]|\\.)*)'\s*\)/g,single:true},
];
const unquote=(text,single)=>single?text.replace(/\\'/g,"'").replace(/\\\\/g,'\\'):JSON.parse('"'+text+'"');

function files(dir){
 let out=[];
 for(const name of readdirSync(dir)){
  const path=join(dir,name);
  if(statSync(path).isDirectory()){if(name!=='node_modules')out=out.concat(files(path));}
  else if(/\.(tsx?|mjs)$/.test(name)&&!name.endsWith('.d.mts'))out.push(path);
 }
 return out;
}

export function extractMessages(){
 const catalogue={},where={};
 for(const folder of folders){
  let list;try{list=files(join(root,folder));}catch{continue;}
  for(const file of list){
   const source=readFileSync(file,'utf8');
   for(const {kind,re,single} of patterns){
    for(const match of source.matchAll(re)){
     if(kind==='plural'){const one=unquote(match[1]),other=unquote(match[2]);catalogue[other]={one,other};}
     else{const text=unquote(match[1],single);if(text&&!(text in catalogue))catalogue[text]=text;}
     const key=kind==='plural'?unquote(match[2]):unquote(match[1],single);(where[key]??=new Set()).add(relative(root,file).replace(/\\/g,'/'));
    }
   }
  }
 }
 const sorted=Object.fromEntries(Object.keys(catalogue).sort((a,b)=>a.localeCompare(b,'en')).map(key=>[key,catalogue[key]]));
 return {catalogue:sorted,where};
}

if(process.argv[1]&&import.meta.url.endsWith(process.argv[1].replace(/\\/g,'/').split('/').pop())){
 const {catalogue}=extractMessages(),target=join(root,'messages','en.json'),text=JSON.stringify(catalogue,null,1)+'\n';
 let current='';try{current=readFileSync(target,'utf8');}catch{}
 if(process.argv.includes('--review')){
  // A spreadsheet for native speakers to check the drafts: one row per phrase (two for phrases with a plural).
  const {where}=extractMessages(),load=name=>{try{return JSON.parse(readFileSync(join(root,'messages',name+'.json'),'utf8'));}catch{return {};}};
  const hi=load('hi'),kn=load('kn'),cell=value=>{const text=String(value??'');return /^[=+\-@\t\r]/.test(text)?"'"+text:text;};
  const quote=value=>'"'+cell(value).replace(/"/g,'""')+'"',rows=[['English','Form','Hindi (draft)','Kannada (draft)','Used in','Reviewer notes']];
  for(const [key,value] of Object.entries(catalogue)){
   const used=[...(where[key]||[])].sort().join(' ');
   if(typeof value==='object'){for(const form of ['one','other'])rows.push([value[form],form==='one'?'singular':'plural',hi[key]?.[form],kn[key]?.[form],used,'']);}
   else rows.push([key,'',hi[key],kn[key],used,'']);
  }
  writeFileSync(join(root,'docs','translations-review.csv'),'\uFEFF'+rows.map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n');
  console.log('Wrote '+(rows.length-1)+' rows to docs/translations-review.csv.');
 }else
 if(process.argv.includes('--check')){
  if(current!==text){console.error('messages/en.json is out of date. Run: node scripts/extract-messages.mjs');process.exit(1);}
  console.log(`messages/en.json is up to date (${Object.keys(catalogue).length} phrases).`);
 }else{writeFileSync(target,text);console.log(`Wrote ${Object.keys(catalogue).length} phrases to messages/en.json.`);}
}
