import {HttpError} from '../utils/httpError.js'
export function parseCompanyImport(text,format='urls'){
 if(typeof text!=='string'||text.length>60000||!['urls','csv'].includes(format))throw new HttpError(400,'INVALID_IMPORT','Use up to 100 URLs or CSV rows under 60 KB')
 let rows=[]
 if(format==='urls')rows=text.split(/\r?\n/).map(url=>[url.trim()]).filter(r=>r[0])
 else{
  let row=[],cell='',quoted=false
  for(let i=0;i<=text.length;i++){const c=text[i]??'\n';if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++}else quoted=!quoted}else if(!quoted&&(c===','||c==='\n')){row.push(cell.replace(/\r$/,''));cell='';if(c==='\n'){if(row.some(v=>v.trim()))rows.push(row);row=[]}}else cell+=c}
  if(quoted)throw new HttpError(400,'INVALID_IMPORT','CSV has an unmatched quote')
  const header=rows.shift()?.map(s=>s.trim().toLowerCase());if(!header||!header.some(s=>['url','career_url','careers_url'].includes(s)))throw new HttpError(400,'INVALID_IMPORT','CSV needs name and career_url columns')
  const u=header.findIndex(s=>['url','career_url','careers_url'].includes(s)),n=header.findIndex(s=>['name','company','company_name'].includes(s));rows=rows.map(r=>[r[u]?.trim(),n<0?'':r[n]?.trim()])
 }
 if(!rows.length||rows.length>100)throw new HttpError(400,'INVALID_IMPORT','Import 1–100 companies at a time')
 return rows.map(([url,label])=>{if(!url||url.length>2000||label?.length>200)throw new HttpError(400,'INVALID_IMPORT','A company URL or label is missing or too long');return {url,...(label?{label}:{})}})
}
