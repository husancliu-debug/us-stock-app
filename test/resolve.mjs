// 讓 Node 能讀取 App 裡省略副檔名的 import
import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(s.startsWith('.'))return n(s+'.js',c);throw e}}`));
