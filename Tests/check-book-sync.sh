#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
temp=$(mktemp -d "${TMPDIR:-/private/tmp}/lumo-book.XXXXXXXX")
trap 'rm -rf "$temp"' EXIT
sed '/^@MainActor final class PocketSync/,$d' App/Pocket.swift > "$temp/Wire.swift"
node - "$1" "$2" "$temp" <<'JS'
const fs=require('fs'),s=require('./Web/schedule'),b=s.chain;
const [raw,paper,root]=process.argv.slice(2);
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const value=b.attach(s.paperState(read(paper)),read(raw));
const save=(name,data=value)=>fs.writeFileSync(root+'/'+name+'.json',JSON.stringify(b.packet(data)));
save('seed');
for(const op of ['start','row','row','pause'])b.act(value,op,{base:value.chain.blocks[0].date});
const ids=b.selections(value)[0].rows.map(r=>r.id);
const deleted=b.changeSelection(value,ids);
const restored=b.changeSelection(deleted,ids,true);
if(JSON.stringify(b.catalog(restored))!==JSON.stringify(b.catalog(value)))throw Error('restore');
save('after',deleted);
JS
swiftc Family/App/{Report,Briefing,Classroom,Recitation,Sync}.swift "$temp/Wire.swift" Tests/CheckBookSync.swift -o "$temp/check"
"$temp/check" "$temp"
