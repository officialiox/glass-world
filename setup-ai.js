import {createInterface} from 'node:readline/promises'
import {readFile,writeFile} from 'node:fs/promises'
import {Writable} from 'node:stream'

async function configure(){
  if(!process.stdin.isTTY)throw Error('Run in an interactive terminal.')
  const silent=new Writable({write(_data,_encoding,done){done()}})
  const prompt=createInterface({input:process.stdin,output:silent,terminal:true,historySize:0})
  let key
  try {
    process.stdout.write('Paste your Google AI Studio key (input hidden), then press Enter: ')
    key=(await prompt.question('')).trim()
  } finally {
    prompt.close()
    process.stdout.write('\n')
  }
  if(!/^[A-Za-z0-9_.-]{25,256}$/.test(key))throw Error('Check the key format.')
  const file=new URL('./.env',import.meta.url)
  const current=await readFile(file,'utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e})
  const rest=current.replace(/^[ \t]*(?:export\s+)?GEMINI_API_KEY[ \t]*=.*$/gm,'').trimEnd()
  await writeFile(file,rest+'\nGEMINI_API_KEY='+key+'\n',{mode:0o600})
  console.log('Key saved to .env. Refresh the site in two seconds, or run npm start if the server is stopped.')
}
configure().catch(()=>{console.error('Setup failed. Use an interactive terminal and check the key format and file permissions.');process.exitCode=1})
