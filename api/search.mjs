import {search} from './_provider.mjs'; import {guard,ok,fail} from './_guard.mjs';
export default async function handler(req,res){ if(!guard(req,res))return;
  const q=String(req.query.q||'').trim().slice(0,80);
  if(!q) return res.status(400).json({success:false,error:'q is required'});
  try{ ok(res,await search(q,Math.min(20,Math.max(1,Number(req.query.page)||1)))); }catch(e){ fail(res,e); } }
