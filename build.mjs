import { mkdir, cp } from 'node:fs/promises'
await mkdir('dist',{recursive:true})
await cp('app','dist',{recursive:true})
console.log('Built local browser application in dist/')
