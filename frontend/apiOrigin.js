export function validateApiOrigin(value,production=false){
 if(!value)return ''
 try{
  const url=new URL(value)
  if(url.origin!==value||url.username||url.password||!['https:','http:'].includes(url.protocol)||production&&url.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(url.hostname))throw Error()
  return value
 }catch{throw Error('VITE_API_URL must be empty for same-origin routing or an exact HTTPS API origin in production')}
}
