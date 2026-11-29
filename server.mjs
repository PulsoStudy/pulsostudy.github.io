import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const root = new URL('.', import.meta.url).pathname;
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json','.pdf':'application/pdf','.webp':'image/webp','.webmanifest':'application/manifest+json'};
const port=Number(process.env.PORT||4173);
createServer(async(req,res)=>{try{let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html'; const file=normalize(join(root,p)); if(!file.startsWith(root))throw Error('bad path'); const s=await stat(file); if(!s.isFile())throw Error('not file'); res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':'no-cache'});res.end(await readFile(file));}catch{res.writeHead(404);res.end('No encontrado');}}).listen(port,'127.0.0.1',()=>console.log(`Pulso Study listo en http://localhost:${port}`));
