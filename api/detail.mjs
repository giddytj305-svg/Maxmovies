import {detail} from './_provider.mjs'; import {guard,ok,fail} from './_guard.mjs';
export default async function handler(req,res){ if(!guard(req,res))return;
  const id=String(req.query.id||'').trim().slice(0,40);
  if(!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return res.status(400).json({success:false,error:'id is required'});
  try{ ok(res,await detail(id,String(req.query.detailPath||'').slice(0,120))); }catch(e){ fail(res,e); } }
