const hits=new Map();
export function guard(req,res){
  const ip=(req.headers['x-forwarded-for']||'').split(',')[0].trim()||'unknown';
  if(req.method!=='GET'){res.setHeader('Allow','GET');res.status(405).json({success:false,error:'Method not allowed'});return false;}
  const now=Date.now(), win=60000, max=30;
  const arr=(hits.get(ip)||[]).filter(t=>now-t<win); arr.push(now); hits.set(ip,arr);
  if(arr.length>max){res.status(429).json({success:false,error:'Too many requests, try again in a minute'});return false;}
  res.setHeader('Cache-Control','public, s-maxage=120, stale-while-revalidate=600');
  return true;
}
export const ok=(res,data)=>res.status(200).json({developer:'Max',success:true,code:200,data});
export const fail=(res,e)=>res.status(502).json({developer:'Max',success:false,code:502,error:String(e?.message||e).slice(0,200)});
