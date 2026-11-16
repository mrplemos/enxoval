import test from 'node:test';
import assert from 'node:assert/strict';
import {calculate,validateData,matches} from '../src/domain.js';
import {isDisposableDiaper} from '../src/diapers.js';
import {publicSnapshot} from '../src/netlify-data-service.js';

const item=(id,size,quantity,phase='RN')=>({
 id,category:'Higiene',type:'Fraldas descartáveis',
 description:'Pacote de fraldas',quantity,unit:'unidade',phase,
 brand:'',color:'',gift:'Nome reservado',fabric:'',...(size?{diaperSize:size}:{})
});
const benchmark=(id,size,target,phase='Sem fase')=>({
 id,category:'Higiene',type:'Fraldas descartáveis',description:'Fraldas descartáveis',
 phase,target,unit:'unidade',rule:'Tipo N2',priority:'Alta',
 timing:'Comprar agora',sources:'',...(size?{diaperSize:size}:{})
});
test('RN e P são metas independentes mesmo em fases diferentes',()=>{
 const items=[item('r','RN',40,'Sem fase'),item('p','P',100,'RN'),item('m','M',90,'3–6 meses')];
 const b=[benchmark('rn','RN',60,'3–6 meses'),benchmark('p','P',150,'RN'),benchmark('m','M',90)];
 const d=validateData({schemaVersion:3,items,benchmarks:b});
 const rows=calculate(d.items,d.benchmarks);
 assert.deepEqual(rows.map(r=>[r.have,r.need]),[[40,20],[100,50],[90,0]]);
 assert.equal(matches(items[0],b[1]),false);
});
test('inventário legado sem tamanho permanece válido e não é reclassificado',()=>{
 const old=item('legacy',null,24,'RN'),target=benchmark('legacy-b',null,30,'RN');
 const data=validateData({schemaVersion:3,items:[old],benchmarks:[target]});
 assert.equal(Object.hasOwn(data.items[0],'diaperSize'),false);
 assert.equal(calculate(data.items,data.benchmarks)[0].have,24);
 assert.equal(calculate(data.items,[benchmark('p','P',50)])[0].have,0);
});
test('unidades em pacote não podem ser confundidas com unidades individuais',()=>{
 const invalid=item('bad','P',2);
 invalid.unit='pacote';
 assert.throws(()=>validateData({schemaVersion:3,items:[invalid],benchmarks:[]}),/unidades individuais/);
});
test('fraldas de pano não entram em metas de descartáveis',()=>{
 const cloth={...item('cloth',null,2),type:'Fralda de boca',description:'Fralda de boca'};
 assert.equal(isDisposableDiaper(cloth),false);
 const sized={...cloth,diaperSize:'P'};
 assert.throws(()=>validateData({schemaVersion:3,items:[sized],benchmarks:[]}),/descartáveis/);
});
test('leitura pública preserva tamanho e oculta presenteadores',()=>{
 const snapshot={schemaVersion:3,items:[item('p','P',40)],benchmarks:[benchmark('target','P',100)]};
 const pub=publicSnapshot(snapshot);
 assert.equal(pub.items[0].diaperSize,'P');
 assert.equal(pub.items[0].gift,'');
 assert.equal(snapshot.items[0].gift,'Nome reservado');
});

test('detalhes como pants, marca e tamanho são armazenados sem mudar a contagem',()=>{
 const pants={...item('pants','M',88,'Sem fase'),brand:'Marca A',
   diaperDetails:'Tipo pants; embalagem noturna'};
 const regular={...item('regular','M',52,'RN'),brand:'Marca B',
   diaperDetails:'Modelo tradicional'};
 const snapshot=validateData({schemaVersion:3,items:[pants,regular],
   benchmarks:[benchmark('goal','M',200)]});
 assert.equal(calculate(snapshot.items,snapshot.benchmarks)[0].have,140);
 assert.equal(snapshot.items[0].brand,'Marca A');
 assert.equal(snapshot.items[0].diaperDetails,'Tipo pants; embalagem noturna');
 assert.equal(publicSnapshot(snapshot).items[0].diaperDetails,'Tipo pants; embalagem noturna');
 assert.throws(()=>validateData({...snapshot,items:[{...pants,diaperDetails:5}]}),/Comentários/);
});
