import {home} from './_provider.mjs'; import {guard,ok,fail} from './_guard.mjs';
export default async function handler(req,res){ if(!guard(req,res))return;
  try{ ok(res,await home()); }catch(e){ fail(res,e); } }
