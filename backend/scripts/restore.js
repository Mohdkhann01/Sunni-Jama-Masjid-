import 'dotenv/config'
import {verifyBackup} from '../src/services/books.js'
import {MongoClient,BSON} from 'mongodb'
import {createReadStream} from 'node:fs'
import {createGunzip} from 'node:zlib'
import {createInterface} from 'node:readline'
import {ensure} from '../src/db/connection.js'
const name=process.argv[2]
if(!/^restore_[a-zA-Z0-9_]+$/.test(name)||!process.argv[3])throw Error('Usage: node scripts/restore.js restore_newname file.ndjson.gz')
await verifyBackup(process.argv[3])
const client=await MongoClient.connect(process.env.MONGODB_URI)
try{
 const db=client.db(name)
 if((await db.listCollections().toArray()).length)throw Error('Use a new empty database.')
 const stream=createInterface({input:createReadStream(process.argv[3]).pipe(createGunzip())})
 for await(const line of stream){
 const r=BSON.EJSON.parse(line)
 if(r.name==='users'){delete r.doc.resetHash;delete r.doc.expires}
 await db.collection(r.name).insertOne(r.doc)
 }
 await ensure(db);console.log('Restore complete. Verify balances before switching databases.')
}finally{await client.close()}
