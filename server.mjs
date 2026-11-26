import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
const root=fileURLToPath(new URL(process.argv.includes('--dist')?'./dist/':'./app/',import.meta.url))
const files=['index.html','style.css','main.js','engine.js','io.js','sample.js']
const mime={html:'text/html',css:'text/css',js:'text/javascript'}
const port=Number(process.env.PORT || 4173)
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname
  const name=path==='/'?'index.html':path.slice(1)
  if(!files.includes(name)){res.writeHead(404).end();return}
  try {
    const data=await readFile(join(root,name))
    res.writeHead(200,{'Content-Type':mime[name.split('.').pop()]+'; charset=utf-8','Cache-Control':'no-store'}).end(data)
  }catch{res.writeHead(500).end('Could not read application file. Check the build and relaunch.')}
})
server.listen(port,'127.0.0.1',()=>console.log('Open http://127.0.0.1:'+server.address().port))
