import {trending} from './_provider.mjs'; import {guard,ok,fail} from './_guard.mjs';
export default async function handler(req,res){ if(!guard(req,res))return;
  try{ ok(res,await trending(Math.min(20,Math.max(1,Number(req.query.page)||1)))); }catch(e){ fail(res,e); } }
