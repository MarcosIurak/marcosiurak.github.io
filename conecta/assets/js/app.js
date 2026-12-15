{
// Configuracao e utilitarios
const HOSP='Hospital Municipal São Lucas';
const UBS=['UBS Interlagos','UBS Vila Nova','UBS Jardim das Flores','UBS Centro','UBS São José'];
// Contatos fictícios (prefixo 95555 reservado para ficção)
const UBSTEL={'UBS Interlagos':'(43) 95555-0170','UBS Vila Nova':'(11) 95555-0171','UBS Jardim das Flores':'(11) 95555-0172','UBS Centro':'(11) 95555-0173','UBS São José':'(11) 95555-0174'};
const HOSPTEL='(43) 95555-0100';
// Local (bairro) da unidade, quando conhecido
const UBSLOC={'UBS Interlagos':'Chefe Newton · Londrina (PR)'};
const ubsNome=u=>u+(UBSLOC[u]?' ('+UBSLOC[u].split(' · ')[0]+')':'');
const KEY='altaConectada.v6';
const pad=n=>String(n).padStart(2,'0');
const iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=()=>{const d=new Date();d.setHours(0,0,0,0);return d};
const day=n=>{const d=today();d.setDate(d.getDate()+n);return iso(d)};
const parse=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const br=s=>s?s.slice(8,10)+'/'+s.slice(5,7)+'/'+s.slice(0,4):'—';
const now=()=>{const d=new Date();return iso(d)+' '+pad(d.getHours())+':'+pad(d.getMinutes())};
const stamp=(n,h)=>day(n)+' '+h;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const lines=s=>String(s||'').split('\n').map(x=>x.trim()).filter(Boolean);
// LGPD: o QR leva só um token aleatório (sem nome, CPF ou diagnóstico), gerado com
// criptografia do navegador. O token tem 128 bits; o código para digitar tem 8 caracteres
// (~40 bits) e só funciona com login, dentro da validade e com limite de tentativas.
const ALFA='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const rnd=n=>{const b=new Uint32Array(n);crypto.getRandomValues(b);return Array.from(b,x=>ALFA[x%ALFA.length]).join('')};
const newCode=()=>{const c=rnd(8);return 'AC-'+c.slice(0,4)+'-'+c.slice(4)};
const newTok=()=>{const b=new Uint8Array(16);crypto.getRandomValues(b);return 'ac1.'+Array.from(b,x=>x.toString(16).padStart(2,'0')).join('')};
const VALID=30; // dias de validade do código depois da data de retorno
const expOf=(retorno,dias)=>{const d=parse(retorno);d.setDate(d.getDate()+(Number(dias)||VALID));return iso(d)};
const normCod=s=>{const c=String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');return c.length===10&&c.startsWith('AC')?'AC-'+c.slice(2,6)+'-'+c.slice(6):String(s||'').trim().toUpperCase()};

// Formulário padrão do prontuário: seções e campos
// Campo: [chave, rótulo, tipo (text|date|sel|area|list|ubs), largura total ou opções]
const FORM=[
 {t:'Identificação do paciente',f:[['nome','Nome completo','text',1],['nasc','Data de nascimento','date'],['sexo','Sexo','sel',['','Feminino','Masculino','Outro']],['cpf','CPF'],['rg','RG'],['cns','Cartão SUS (CNS)'],['end','Endereço','text',1],['tel','Contato'],['conv','Convênio'],['resp','Responsável legal (quando houver)','text',1]]},
 {t:'Anamnese',f:[['queixa','Queixa principal','text',1],['hda','História da doença atual','area'],['antec','Doenças e cirurgias prévias (uma por linha)','list'],['alerg','Alergias','text',1],['meds','Medicamentos em uso (um por linha)','list'],['habitos','Hábitos de vida','text',1],['fam','Histórico familiar','text',1]]},
 {t:'Exame físico',f:[['sinais','Sinais vitais','text',1],['exfis','Exame dos sistemas','area']]},
 {t:'Exames complementares',f:[['exames','Resultados e laudos (um por linha)','list'],['pend','Exames pendentes: resultado a acompanhar ou exame a fazer (um por linha)','list']]},
 {t:'Diagnósticos',f:[['hipo','Hipóteses diagnósticas iniciais','text',1],['diag','Diagnóstico definitivo'],['cid','CID-10']]},
 {t:'Tratamento e prescrições',f:[['proced','Medicações e procedimentos realizados (um por linha)','list'],['receita','Receita de alta','meds'],['orient','Orientações e plano terapêutico (uma por linha)','list'],['alerta','Sinais de alerta para o paciente (um por linha)','list']]},
 {t:'Evolução clínica',f:[['evol','Registros em ordem cronológica (um por linha)','list']]},
 {t:'Outros documentos',f:[['resumo','Relatório de alta','area'],['docs','Termos, atestados e recusas de conduta (um por linha)','list']]},
 {t:'Encaminhamento para a UBS',f:[['ubs','UBS de referência','ubs'],['retorno','Retorno na UBS até','date'],['agenda','Consulta marcada na UBS (data, hora e profissional)','text',1],['ubsTel','Telefone da UBS'],['valid','Validade do QR depois do retorno','days']]}
];
const FIELDS=FORM.flatMap(s=>s.f);
// Primeiro uso: o que a UBS precisa para agir aparece aberto; o resto do prontuário fica recolhido
const ESS=[['diag','Diagnóstico principal'],['cid'],['receita','Medicamentos da alta: como tomar e o que mudou'],['orient','Cuidados em casa e encaminhamentos (um por linha)'],['alerta','Sinais de alerta (um por linha)'],['pend','Exames pendentes: resultado a acompanhar na UBS (um por linha)'],['ubs'],['retorno'],['agenda'],['ubsTel'],['valid']];
const ESSK=ESS.map(e=>e[0]);
const essField=([k,lbl])=>{const f=FIELDS.find(x=>x[0]===k).slice();if(lbl)f[1]=lbl;if(k==='diag')f[3]=1;return f};
// Medicações estruturadas: remédio e dose, como tomar (horários) e situação em relação ao uso anterior
const MSIT={novo:'Novo',alt:'Dose alterada',mant:'Continua',susp:'Suspenso'};
const normMed=x=>{if(typeof x!=='string')return x;const i=x.indexOf(', ');return i>0?{m:x.slice(0,i),h:x.slice(i+2),s:''}:{m:x,h:'',s:''}};
const meds=p=>(p.receita||[]).map(normMed);
const medTxt=x=>x.m+(x.h?' — '+x.h:'')+(x.s?' ('+MSIT[x.s]+')':'');
const vOf=(p,k)=>k==='receita'?meds(p).map(medTxt):p[k];
function medsHTML(p,pac){
 return '<ul class="meds">'+meds(p).map(x=>'<li class="s-'+(x.s||'')+'"><b>'+esc(x.m)+'</b>'+(x.s?'<span class="ms ms-'+x.s+'">'+MSIT[x.s]+'</span>':'')+'<span class="mh">'+esc(x.s==='susp'&&pac?'Pare de tomar este remédio':x.h||'—')+'</span></li>').join('')+'</ul>';
}
function contHTML(p,pac){
 return '<div class="sec2 blk"><h4>'+(pac?'Contatos':'Contatos e retorno')+'</h4><dl class="ct">'+(pac?'':'<dt>Retorno na UBS até</dt><dd>'+br(p.retorno)+'</dd>')+(has(p.agenda)?'<dt>Consulta marcada</dt><dd>'+esc(p.agenda)+'</dd>':'')+
  '<dt>'+esc(p.ubs)+(UBSLOC[p.ubs]?'<br><small>'+esc(UBSLOC[p.ubs])+'</small>':'')+'</dt><dd>'+esc(p.ubsTel||UBSTEL[p.ubs]||'—')+'</dd><dt>'+esc(p.hosp)+(pac?' (dúvidas sobre a internação)':'')+'</dt><dd>'+HOSPTEL+'</dd></dl></div>';
}
const medRow=x=>'<div class="medrow"><input class="m-m" aria-label="Remédio e dose" placeholder="Remédio e dose" value="'+esc(x.m)+'"><input class="m-h" aria-label="Como tomar e horários" placeholder="Ex.: 12/12h (8h e 20h)" value="'+esc(x.h)+'"><select class="m-s" aria-label="Situação">'+[['','Situação…']].concat(Object.entries(MSIT)).map(([k,v])=>'<option value="'+k+'"'+(k===(x.s||'')?' selected':'')+'>'+v+'</option>').join('')+'</select><button type="button" class="m-x" aria-label="Remover remédio">×</button></div>';
const setMeds=a=>{const t=document.getElementById('f-receita');if(t)t.innerHTML=(a.length?a:[{m:'',h:'',s:''}]).map(medRow).join('')};
const getMeds=()=>[...document.querySelectorAll('#f-receita .medrow')].map(r=>({m:r.querySelector('.m-m').value.trim(),h:r.querySelector('.m-h').value.trim(),s:r.querySelector('.m-s').value})).filter(x=>x.m);
const grow=()=>document.querySelectorAll('.ess textarea').forEach(t=>{t.style.height='auto';t.style.height=(t.scrollHeight+2)+'px'});
const isList=k=>FIELDS.some(f=>f[0]===k&&f[2]==='list');
const has=v=>Array.isArray(v)?v.length>0:!!(v&&String(v).trim()&&v!=='—');

// Dados fictícios de pacientes internados (prontuário do hospital)
const INTERNADOS=[
 // Persona do pitch: Sr. Francisco, 70 anos, mora sozinho, referência na UBS Interlagos
 {nome:'Francisco Alves de Souza',nasc:'1956-07-19',sexo:'Masculino',cpf:'356.104.982-73',rg:'5.903.221-8',cns:'700 0083 4419 2706',end:'Rua das Palmeiras, 132 · São Jorge · Londrina (PR)',tel:'(43) 95555-0163',conv:'SUS',resp:'Viúvo, mora sozinho, sem cuidador no domicílio',
  queixa:'Ferida na perna esquerda com vermelhidão e febre',hda:'Úlcera na perna esquerda há 2 meses, com piora de vermelhidão, dor e febre há 4 dias. Internado com infecção de pele e falta de ar aos esforços.',antec:['Hipertensão arterial','Insuficiência cardíaca','Insuficiência venosa crônica'],alerg:'Nega alergias',meds:['Losartana 50 mg'],habitos:'Ex-tabagista. Caminha pouco.',fam:'Sem dados relevantes.',
  sinais:'PA 132x80 · FC 74 · FR 18 · Tax 36,4 °C · SpO2 95%',exfis:'Lesão de 6 x 4 cm na face medial da perna esquerda, com tecido de granulação e sem secreção. Edema leve nos tornozelos.',
  exames:['Ecocardiograma: fração de ejeção 40%','Doppler venoso: insuficiência venosa, sem trombose','Hemograma e PCR normais na alta','Creatinina 1,0 mg/dL e potássio 4,3'],
  hipo:'Celulite em membro inferior; insuficiência cardíaca descompensada',diag:'Úlcera venosa infectada na perna esquerda e insuficiência cardíaca compensada',cid:'L97',
  proced:['Antibiótico venoso por 10 dias','Desbridamento e curativo da lesão','Ajuste de diurético e anti-hipertensivo'],receita:[{m:'Cefalexina 500 mg',h:'6/6h (6h, 12h, 18h e 24h) por mais 5 dias',s:'novo'},{m:'Furosemida 40 mg',h:'1x ao dia, às 8h',s:'novo'},{m:'Losartana 50 mg',h:'12/12h (8h e 20h). Antes: 1x ao dia',s:'alt'}],pend:['Cultura da secreção da ferida: resultado em 3 dias'],ag:{d:4,h:'9h',q:'Enf. Ana Ribeiro (curativo)'},orient:['Curativo 2x ao dia com sulfadiazina de prata 1%, conforme prescrição','Consulta com o médico da UBS (acompanhamento cardíaco)','Retorno ao Ambulatório de Especialidades em 20 dias','Visita domiciliar do ACS: mora sozinho e sem cuidador','Conciliação dos remédios com a farmácia da UBS'],alerta:['Febre, pus ou vermelhidão aumentando na ferida','Falta de ar ou inchaço nas pernas piorando'],
  evol:['Dia 1: febre e celulite extensa, iniciado antibiótico venoso','Dia 5: sem febre, desbridamento da lesão','Dia 10: diurético ajustado, sem falta de ar','Dia 15: estável, alta com curativo domiciliar'],
  resumo:'Internado por 15 dias com úlcera venosa infectada na perna esquerda e insuficiência cardíaca descompensada. Tratado com antibiótico, desbridamento e ajuste da medicação. Alta estável, com 3 remédios orais e curativo 2 vezes ao dia.',docs:['Receituário de alta','Cartão de retorno ao Ambulatório de Especialidades em 20 dias'],ubs:'UBS Interlagos',ret:5},
 {nome:'Luiz Carlos Mendes',nasc:'1966-03-14',sexo:'Masculino',cpf:'418.302.776-15',rg:'23.481.906-2',cns:'700 0041 8823 5510',end:'Rua das Acácias, 214 · Jardim das Flores',tel:'(11) 95555-0142',conv:'SUS',resp:'',
  queixa:'Falta de ar e tosse com catarro há 4 dias',hda:'Piora progressiva da falta de ar, tosse com escarro amarelado e chiado. Chegou ao pronto-socorro com saturação de 86%.',antec:['DPOC diagnosticada em 2018','Hipertensão arterial'],alerg:'Nega alergias',meds:['Formoterol + budesonida 12/400 mcg','Losartana 50 mg'],habitos:'Ex-tabagista (40 maços-ano, parou em 2019). Sedentário.',fam:'Pai com enfisema.',
  sinais:'PA 136x84 · FC 88 · FR 20 · Tax 36,4 °C · SpO2 93% em ar ambiente',exfis:'Murmúrio vesicular diminuído, sibilos esparsos. Sem edema de membros.',
  exames:['Gasometria de alta sem retenção de CO2','Raio X de tórax: hiperinsuflação, sem consolidação','Hemograma sem leucocitose na alta'],
  hipo:'Exacerbação de DPOC; pneumonia',diag:'DPOC exacerbada',cid:'J44.1',
  proced:['Oxigênio e nebulização com broncodilatador','Prednisona 40 mg por 5 dias','Amoxicilina + clavulanato por 7 dias'],receita:[{m:'Formoterol + budesonida 12/400 mcg',h:'1 inalação 12/12h (8h e 20h)',s:'mant'},{m:'Prednisona 40 mg',h:'1x ao dia, às 8h, por mais 3 dias',s:'novo'},{m:'Salbutamol spray',h:'2 jatos se falta de ar',s:'novo'},{m:'Losartana 50 mg',h:'1x ao dia, às 8h',s:'mant'}],pend:['Cultura do escarro: resultado em 3 dias'],ag:{d:5,h:'14h',q:'consulta médica'},orient:['Revisar técnica inalatória','Avaliar vacina contra influenza e pneumococo'],alerta:['Falta de ar em repouso','Febre'],
  evol:['Dia 1: SpO2 86%, iniciado oxigênio e broncodilatador','Dia 3: melhora da falta de ar, retirada do oxigênio','Dia 6: estável em ar ambiente, alta'],
  resumo:'Internado por 6 dias com exacerbação de DPOC. Tratado com broncodilatador, corticoide e antibiótico. Alta estável, saturação 93% em ar ambiente.',docs:['Termo de consentimento para internação assinado'],ubs:'UBS Jardim das Flores',ret:7},
 {nome:'Rita de Cássia Souza',nasc:'1997-08-02',sexo:'Feminino',cpf:'527.913.408-61',rg:'41.220.583-7',cns:'700 0092 1176 3304',end:'Av. Brasil, 1020, apto 32 · Vila Nova',tel:'(11) 95555-0187',conv:'SUS',resp:'',
  queixa:'Dor de cabeça e pressão alta com 37 semanas de gestação',hda:'Gestante de 37 semanas com PA 160x110, dor de cabeça e inchaço. Indicada a interrupção da gestação.',antec:['Primeira gestação','Sem cirurgias prévias'],alerg:'Alergia a penicilina',meds:['Sulfato ferroso','Ácido fólico'],habitos:'Não fuma e não bebe.',fam:'Mãe hipertensa.',
  sinais:'PA 138x88 · FC 80 · FR 16 · Tax 36,6 °C',exfis:'Ferida operatória limpa, sem sinais de infecção. Útero contraído. Amamentando com boa pega.',
  exames:['Plaquetas e enzimas hepáticas normais na alta','Proteinúria em queda'],
  hipo:'Pré-eclâmpsia grave',diag:'Pré-eclâmpsia, puerpério de cesárea',cid:'O14.1',
  proced:['Sulfato de magnésio por 24 horas','Cesárea com 37 semanas','Nifedipino oral'],receita:[{m:'Nifedipino retard 20 mg',h:'12/12h (8h e 20h)',s:'novo'},{m:'Sulfato ferroso 40 mg Fe',h:'1x ao dia, antes do almoço',s:'mant'},{m:'Dipirona 1 g',h:'até de 6/6h, se dor',s:'novo'}],pend:['Anatomopatológico da placenta: resultado em 15 dias'],ag:{d:3,h:'10h',q:'aferição de pressão e consulta puerperal'},orient:['Medir pressão em 3 dias na UBS','Retirar pontos em 7 a 10 dias','Consulta puerperal e do recém-nascido'],alerta:['Dor de cabeça forte, visão embaçada ou falta de ar','Febre ou vermelhidão na ferida da cesárea'],
  evol:['Dia 1: cesárea, recém-nascido com 3.010 g, Apgar 9/10','Dia 2: pressão controlada com nifedipino','Dia 4: estável, alta com o bebê'],
  resumo:'Cesárea com 37 semanas por pré-eclâmpsia. Pressão controlada com medicação oral. Recém-nascido saudável, em aleitamento materno.',docs:['Termo de consentimento para cesárea','Declaração de nascido vivo'],ubs:'UBS Vila Nova',ret:3},
 {nome:'Benedito Ramos',nasc:'1950-11-21',sexo:'Masculino',cpf:'203.677.154-90',rg:'9.844.102-1',cns:'700 0055 6620 9918',end:'Rua São José, 88 · São José',tel:'(11) 95555-0119',conv:'SUS',resp:'Marta Ramos (filha) · (11) 95555-0120',
  queixa:'Febre e confusão mental há 2 dias',hda:'Febre de 39 °C, ardência ao urinar e sonolência. Chegou com pressão baixa ao pronto-socorro.',antec:['Hipertensão arterial','Hiperplasia prostática'],alerg:'Nega alergias',meds:['Losartana 50 mg'],habitos:'Não fuma. Bebe pouca água.',fam:'Sem dados relevantes.',
  sinais:'PA 128x76 · FC 78 · FR 16 · Tax 36,5 °C · SpO2 96%',exfis:'Orientado e hidratado. Sem dor lombar à percussão.',
  exames:['Urocultura: E. coli sensível a ciprofloxacino','Creatinina de alta 1,1 mg/dL'],
  hipo:'Sepse de foco urinário; pielonefrite',diag:'Infecção urinária com sepse, tratada',cid:'A41.5',
  proced:['Ceftriaxona venosa por 5 dias','Hidratação venosa','Troca para antibiótico oral'],receita:[{m:'Ciprofloxacino 500 mg',h:'12/12h (8h e 20h) por mais 5 dias',s:'novo'},{m:'Losartana 50 mg',h:'1x ao dia, às 8h',s:'mant'}],pend:['Urocultura de controle: colher 7 dias após o fim do antibiótico'],ag:{d:5,h:'9h',q:'visita do ACS e consulta de enfermagem'},orient:['Aumentar ingesta de água','Visita domiciliar do ACS na primeira semana'],alerta:['Febre ou confusão mental'],
  evol:['Dia 1: pressão baixa, hidratação e antibiótico venoso','Dia 3: sem febre e lúcido','Dia 8: creatinina normal, alta'],
  resumo:'Internado por 8 dias com sepse de foco urinário. Recebeu antibiótico venoso, troca para oral na alta. Função renal voltou ao normal.',docs:['Responsável legal ciente do plano de alta'],ubs:'UBS São José',ret:5}
];

// Dados ficticios e persistencia
function seed(){
 const EX={
  1:{sexo:'Feminino',cpf:'312.554.870-42',end:'Rua das Flores, 45 · Vila Nova',tel:'(11) 95555-0101',queixa:'Inchaço nas pernas e falta de ar',alerg:'Nega alergias',sinais:'PA 118x72 · FC 64 · SpO2 95%',cid:'I50.0'},
  2:{sexo:'Masculino',cpf:'450.218.339-07',end:'Rua Ipê, 300 · Jardim das Flores',tel:'(11) 95555-0102',queixa:'Ferida no pé que não cicatriza',alerg:'Alergia a sulfa',sinais:'PA 132x82 · FC 76 · glicemia 168 mg/dL',cid:'E11.5'},
  3:{sexo:'Feminino',cpf:'287.640.115-23',end:'Rua Central, 12 · Centro',tel:'(11) 95555-0103',queixa:'Febre e tosse há 5 dias',alerg:'Nega alergias',sinais:'PA 124x78 · FC 84 · Tax 36,8 °C · SpO2 95%',cid:'J18.9'},
  4:{sexo:'Masculino',cpf:'605.371.248-80',end:'Rua Vila Nova, 700 · Vila Nova',tel:'(11) 95555-0104',queixa:'Dor abdominal à direita',alerg:'Nega alergias',sinais:'PA 120x80 · FC 72 · Tax 36,5 °C',cid:'K35.8'},
  5:{sexo:'Feminino',cpf:'118.209.664-35',end:'Rua São Bento, 9 · São José',tel:'(11) 95555-0105',resp:'José Oliveira (filho) · (11) 95555-0106',queixa:'Fraqueza no braço esquerdo',alerg:'Nega alergias',sinais:'PA 142x86 · FC 70 · SpO2 97%',cid:'I63.9'},
  6:{sexo:'Masculino',cpf:'734.881.026-19',end:'Av. Central, 501 · Centro',tel:'(11) 95555-0107',queixa:'Dor de cabeça forte e pressão alta',alerg:'Nega alergias',sinais:'PA 150x94 · FC 80',cid:'I10'}
 };
 const mk=(o)=>Object.assign({hosp:HOSP,log:[],conv:'SUS',tok:newTok(),exp:expOf(o.retorno),ubsTel:UBSTEL[o.ubs]},EX[o.id]||{},o);
 return [
  mk({id:1,cod:'AC-7K3M-Q8TD',nome:'Maria José da Silva',nasc:'1959-05-10',cns:'700 0012 3456 7801',ubs:'UBS Vila Nova',diag:'Insuficiência cardíaca descompensada',alta:day(-12),retorno:day(-5),resumo:'Internada por 7 dias com edema e falta de ar. Compensada com diurético venoso, ajuste de medicação.',receita:['Furosemida 40 mg, 1x ao dia','Enalapril 10 mg, 12/12h','Carvedilol 6,25 mg, 12/12h'],exames:['Ecocardiograma: fração de ejeção 35%','Potássio 4,2 na alta'],orient:['Pesar-se todo dia','Restrição de sal'],alerta:['Ganhar 2 kg em 3 dias','Falta de ar ao deitar'],status:'atendido',
   atend:{data:day(-6),prof:'Enf. Ana Ribeiro',conduta:'Peso estável, sem edema. Medicação conferida. Agendada consulta médica.',prox:day(24)},
   log:[{t:stamp(-12,'10:20'),q:'Dr. Paulo Nunes (hospital)',a:'Plano de alta gerado e UBS avisada',k:'h'},{t:stamp(-11,'08:05'),q:'Enf. Ana Ribeiro (UBS Vila Nova)',a:'Abriu o plano pelo QR',k:'a'},{t:stamp(-11,'08:06'),q:'Enf. Ana Ribeiro (UBS Vila Nova)',a:'Confirmou recebimento',k:'o'},{t:stamp(-6,'14:30'),q:'Enf. Ana Ribeiro (UBS Vila Nova)',a:'Registrou atendimento',k:'o'}]}),
  mk({id:2,cod:'AC-P9QR-2WHC',nome:'João Pereira Santos',nasc:'1972-01-23',cns:'700 0034 5612 0987',ubs:'UBS Jardim das Flores',diag:'Diabetes tipo 2 com pé diabético',alta:day(-9),retorno:day(-2),resumo:'Desbridamento de úlcera no pé direito. Glicemia ajustada com insulina NPH.',receita:['Insulina NPH 20 UI manhã e 10 UI noite','Metformina 850 mg, 12/12h','Amoxicilina + clavulanato por 7 dias'],exames:['HbA1c 10,2%','Doppler arterial sem obstrução'],pend:['Cultura da secreção do pé: resultado em 2 dias'],orient:['Curativo diário na UBS','Não andar descalço','Aplicação de insulina ensinada'],status:'recebido',recebido:day(-8),
   busca:[{data:day(-1),prof:'Téc. Marcos Lima',canal:'Telefone',res:'nao',obs:'Caixa postal'}],
   log:[{t:stamp(-9,'16:40'),q:'Dra. Lúcia Prado (hospital)',a:'Plano de alta gerado e UBS avisada',k:'h'},{t:stamp(-8,'09:12'),q:'Téc. Marcos Lima (UBS Jardim das Flores)',a:'Confirmou recebimento',k:'o'},{t:stamp(-1,'10:30'),q:'Téc. Marcos Lima (UBS Jardim das Flores)',a:'Busca ativa: Telefone · Não atendeu',k:'b'}]}),
  mk({id:3,cod:'AC-H4TW-N6JA',nome:'Antônia Ferreira Lima',nasc:'1954-09-30',cns:'700 0078 2290 4415',ubs:'UBS Centro',diag:'Pneumonia comunitária',alta:day(-7),retorno:day(-1),resumo:'Pneumonia em base direita, 5 dias de antibiótico venoso. Alta com antibiótico oral.',receita:['Amoxicilina 875 mg, 12/12h por 5 dias','Paracetamol 750 mg se febre'],exames:['Raio X com melhora parcial','PCR em queda'],pend:['Hemocultura: resultado final em 5 dias úteis'],orient:['Raio X de controle em 30 dias'],alerta:['Febre que não passa'],status:'enviado',
   log:[{t:stamp(-7,'11:00'),q:'Dr. Paulo Nunes (hospital)',a:'Plano de alta gerado e UBS avisada',k:'h'}]}),
  mk({id:4,cod:'AC-2BXN-K7RP',nome:'Carlos Eduardo Rocha',nasc:'1981-04-18',cns:'700 0066 7431 2208',ubs:'UBS Vila Nova',diag:'Pós-operatório de apendicectomia',alta:day(-4),retorno:day(3),resumo:'Apendicectomia por vídeo sem intercorrências.',receita:['Dipirona 1 g, 6/6h se dor','Omeprazol 20 mg em jejum por 14 dias'],exames:['Hemograma normal na alta'],pend:['Anatomopatológico do apêndice: resultado em 10 dias'],orient:['Retirar pontos em 7 a 10 dias','Sem esforço físico por 30 dias'],status:'recebido',recebido:day(-3),
   log:[{t:stamp(-4,'13:15'),q:'Dr. Felipe Ramos (hospital)',a:'Plano de alta gerado e UBS avisada',k:'h'},{t:stamp(-3,'10:40'),q:'Enf. Ana Ribeiro (UBS Vila Nova)',a:'Confirmou recebimento',k:'o'}]}),
  mk({id:5,cod:'AC-M8VE-3YFG',nome:'Francisca Oliveira',nasc:'1945-12-07',cns:'700 0021 9087 6650',ubs:'UBS São José',diag:'AVC isquêmico',alta:day(-2),retorno:day(5),resumo:'AVC isquêmico com fraqueza leve no braço esquerdo. Deambula com apoio.',receita:['AAS 100 mg, 1x ao dia','Atorvastatina 40 mg à noite','Anlodipino 5 mg, 1x ao dia'],exames:['Tomografia: lesão isquêmica pequena','Ecocardiograma sem trombo'],orient:['Fisioterapia pelo NASF/eMulti','Visita domiciliar do ACS'],alerta:['Fraqueza, fala enrolada ou boca torta de repente'],status:'enviado',
   log:[{t:stamp(-2,'15:50'),q:'Dra. Lúcia Prado (hospital)',a:'Plano de alta gerado e UBS avisada',k:'h'}]}),
  mk({id:6,cod:'AC-5FDJ-U9MS',nome:'Pedro Henrique Alves',nasc:'1988-06-25',cns:'700 0049 3318 7726',ubs:'UBS Centro',diag:'Crise hipertensiva',alta:day(-15),retorno:day(-8),resumo:'Pressão 210x120 sem lesão de órgão-alvo. Controlada com ajuste de medicação.',receita:['Losartana 50 mg, 12/12h','Hidroclorotiazida 25 mg, 1x ao dia'],exames:['ECG normal','Creatinina normal'],orient:['Medir pressão 2x por semana','Reduzir sal e álcool'],status:'atendido',
   atend:{data:day(-9),prof:'Dr. Renato Melo',conduta:'PA 138x88. Mantida medicação. Inscrito no grupo de hipertensos.',prox:day(21)},
   log:[{t:stamp(-15,'09:30'),q:'Dr. Felipe Ramos (hospital)',a:'Plano de alta gerado e UBS avisada',k:'h'},{t:stamp(-14,'08:20'),q:'Dr. Renato Melo (UBS Centro)',a:'Confirmou recebimento',k:'o'},{t:stamp(-9,'10:10'),q:'Dr. Renato Melo (UBS Centro)',a:'Registrou atendimento',k:'o'}]})
 ];
}

let S;
const load=()=>{try{const r=localStorage.getItem(KEY);if(r)return JSON.parse(r)}catch(e){}return null};
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}};
S=(window.claude?.hot?.data&&window.claude.hot.data.pac)?window.claude.hot.data:(load()||{pac:seed(),user:null,used:[],sel:{},guia:null,filtro:'todos'});
window.claude?.hot?.snapshot?.(()=>S);

const st=p=>p.status!=='atendido'&&parse(p.retorno)<today()?'atrasado':p.status;
const LBL={enviado:'Aguardando UBS',recebido:'Recebido',atendido:'Atendido',atrasado:'Atrasado'};
const chip=p=>{const s=st(p);return '<span class="chip c-'+s+'">'+LBL[s]+'</span>'};
const age=n=>{if(!n)return '—';const b=parse(n),t=today();let a=t.getFullYear()-b.getFullYear();if(t<new Date(t.getFullYear(),b.getMonth(),b.getDate()))a--;return a};
const byId=id=>S.pac.find(p=>p.id===id);
const log=(p,q,a,k)=>p.log.push({t:now(),q,a,k});

// LGPD: acesso pelo QR ou pelo código
// - acha o plano só pelo token do QR ou pelo código impresso (nada de dados na URL)
// - recusa código revogado ou vencido
// - limita tentativas erradas (5 em 5 min bloqueia por 5 min) contra adivinhação
const MAXT=5,JANELA=5*60e3;
function porChave(q){
 const s=String(q||'').trim();
 const p=S.pac.find(x=>x.tok===s)||S.pac.find(x=>x.cod===normCod(s));
 if(!p)return {err:'nao'};
 if(p.revog)return {p,err:'revogado'};
 if(p.exp&&parse(p.exp)<today())return {p,err:'vencido'};
 return {p};
}
function bloqueio(){const t=S.tent||{};return t.ate&&Date.now()<t.ate?Math.ceil((t.ate-Date.now())/60e3):0}
function falhou(){const t=S.tent=S.tent||{n:0,ini:Date.now()};if(Date.now()-t.ini>JANELA){t.n=0;t.ini=Date.now()}t.n++;if(t.n>=MAXT){t.ate=Date.now()+JANELA;t.n=0;t.ini=Date.now()}save()}
const ERRO={nao:'Nenhum plano encontrado. Confira o código; a busca por nome ou cartão SUS só mostra pacientes desta UBS.',revogado:'Este código foi revogado pelo hospital. Peça ao paciente a guia nova.',vencido:'Este código venceu. O plano continua na lista da UBS de referência.'};
const AVISO='Seus dados de saúde são usados só para continuar o seu cuidado depois da alta (LGPD, art. 11, II, f). Só profissionais da sua UBS, com login, e você, confirmando o CPF, abrem este plano, e cada acesso fica registrado. Para pedir acesso, correção ou informações sobre seus dados, fale com o Encarregado de Dados da Secretaria Municipal de Saúde.';

// Navegacao
const VIEWS=[
 {id:'hospital',n:'1',t:'Hospital',d:'Gera o plano de alta e o QR'},
 {id:'ubs',n:'2',t:'UBS',d:'Lê o QR, confirma e registra'},
 {id:'gestor',n:'3',t:'Gestor',d:'Vê o que foi feito e o que falta'},
 {id:'retorno',n:'4',t:'Retorno',d:'Hospital vê o que a UBS fez',c:'ret'}
];
// Link entre profissionais: #k=<token> (o mesmo token aleatório do QR, sem dados).
// O token sai da barra de endereço na hora e o plano só abre depois do login.
let linkPend=null;
function lerLink(){const m=location.hash.match(/^#k=([A-Za-z0-9._-]+)$/);if(!m)return false;linkPend=m[1];history.replaceState(null,'','#ubs');return true}
let view=lerLink()?'ubs':VIEWS.some(v=>'#'+v.id===location.hash)?location.hash.slice(1):'hospital';
const app=document.getElementById('app');

// Login por perfil (simulado): cada perfil só abre as etapas do seu trabalho
const PERFIS={
 hospital:{t:'Hospital',un:[HOSP],nome:'Dr. Paulo Nunes',d:'Equipe que dá a alta e recebe o paciente de volta',home:'hospital',
  pode:['Gerar o plano de alta e o QR','Enviar a guia ao paciente','Ver o que a UBS fez quando o paciente volta','Revogar o código e gerar um novo'],nao:['Registrar atendimento ou busca ativa da UBS']},
 ubs:{t:'UBS',un:UBS,nome:'Enf. Ana Ribeiro',d:'Equipe da atenção primária que recebe o paciente',home:'ubs',
  pode:['Abrir planos pelo QR, código ou link','Confirmar recebimento e registrar atendimento','Registrar tentativas de busca ativa'],nao:['Abrir pacientes de outra UBS sem motivo registrado']},
 gestor:{t:'Gestão',un:['Secretaria Municipal de Saúde'],nome:'Coord. Helena Costa',d:'Secretaria que acompanha a rede',home:'gestor',
  pode:['Ver os indicadores da rede por período','Acompanhar a busca ativa e cobrar as unidades'],nao:['Abrir o plano clínico do paciente']}
};
const PERF_OF={hospital:'hospital',retorno:'hospital',ubs:'ubs',gestor:'gestor'};
const logado=v=>{const k=PERF_OF[v];return !!S.sess&&S.sess.perfil===k&&(k!=='ubs'||!!S.user)};
// Sem tela de login: cada etapa já abre com o perfil dela (protótipo)
function autoSess(v){const k=PERF_OF[v];
 if(k==='ubs'){if(!S.user)S.user={ubs:(G()&&G().ubs)||UBS[0],nome:PERFIS.ubs.nome};S.sess={perfil:'ubs',nome:S.user.nome,unidade:S.user.ubs}}
 else if(!S.sess||S.sess.perfil!==k){S.sess={perfil:k,nome:PERFIS[k].nome,unidade:PERFIS[k].un[0]};S.user=null}
 save()}
function trocaUBS(u){const nome=S.user&&S.user.ubs===u?S.user.nome:PERFIS.ubs.nome;S.user={ubs:u,nome};S.sess={perfil:'ubs',nome,unidade:u};S.sel.ubs=null;S.sel.exc=null;S.sel.ok=null;save();render()}
const quemH=()=>(S.sess&&S.sess.perfil==='hospital'?S.sess.nome:'Dr. Paulo Nunes')+' (hospital)';
function nav(){
 document.getElementById('route').innerHTML=VIEWS.map(v=>'<button class="st '+(v.c||'')+(v.id===view?' on':'')+'" data-v="'+v.id+'" aria-current="'+(v.id===view)+'"><span class="dot">'+v.n+'</span><b>'+v.t+'</b><small>'+v.d+'</small></button>').join('');
 const x=S.sess;
 document.getElementById('who').innerHTML=x?'<span>'+esc(x.nome)+' · '+(x.perfil==='ubs'?'':esc(x.unidade)+' · ')+'perfil '+PERFIS[x.perfil].t+'</span>'+(x.perfil==='ubs'?'<label class="sr-only" for="who-ubs">Unidade</label><select id="who-ubs" class="who-sel">'+UBS.map(u=>'<option'+(u===x.unidade?' selected':'')+'>'+esc(u)+'</option>').join('')+'</select>':''):'';
 const wu=document.getElementById('who-ubs');if(wu)wu.onchange=()=>trocaUBS(wu.value);
}

// Componentes compartilhados das telas
function prontHTML(p){
 return FORM.slice(0,8).map((s,i)=>{
  const rows=s.f.filter(([k])=>has(p[k])).map(([k,label])=>{const v=vOf(p,k);
   const val=Array.isArray(v)?'<ul>'+v.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':esc(k==='nasc'?br(v)+' ('+age(v)+' anos)':v);
   return '<dt>'+esc(label.replace(/ \((um|uma) por linha\)/,''))+'</dt><dd>'+val+'</dd>'}).join('');
  return rows?'<h4 class="ph">'+(i+1)+'. '+s.t+'</h4><dl class="pf">'+rows+'</dl>':''}).join('');
}
function plan(p){
 const sec=(t,a,c)=>a&&a.length?'<div class="sec2 blk'+(c?' '+c:'')+'"><h4>'+t+'</h4><ul>'+a.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div>':'';
 return (meds(p).length?'<div class="sec2 blk"><h4>Medicamentos da alta</h4>'+medsHTML(p)+'</div>':'')+sec('Cuidados e encaminhamentos',p.orient)+sec('Sinais de alerta',p.alerta,'warn')+sec('Exames pendentes: acompanhar na UBS',p.pend,'pend')+contHTML(p)+(has(p.resumo)?'<div class="sec2 blk"><h4>Relatório de alta</h4><div>'+esc(p.resumo)+'</div></div>':'')+sec('Exames',p.exames)+
  '<details class="sec2 pront"><summary>Prontuário completo</summary>'+prontHTML(p)+'</details>';
}
function head(p){
 return '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px"><div><h3 style="font-size:22px;margin:0">'+esc(p.nome)+'</h3><div class="note">'+age(p.nasc)+' anos · CNS '+esc(p.cns||'—')+' · código '+esc(p.cod)+'</div></div>'+chip(p)+'</div>'+
 '<div class="row2" style="margin-top:10px;font-size:14px"><div><b>Diagnóstico</b><br>'+esc(p.diag)+'</div><div><b>Alta</b><br>'+br(p.alta)+' · '+esc(p.hosp)+'</div><div><b>Retorno na UBS até</b><br>'+br(p.retorno)+(p.retOrig?' <span class="note">(reagendado)</span>':'')+'</div><div><b>UBS de referência</b><br>'+esc(p.ubs)+'</div></div>';
}
function timeline(p){
 return '<ul class="tl">'+p.log.slice().reverse().map(l=>'<li class="'+(l.k||'')+'"><time>'+br(l.t.slice(0,10))+' '+l.t.slice(11)+'</time> · '+esc(l.a)+'<br><span class="note">'+esc(l.q)+'</span></li>').join('')+'</ul>';
}
function ubsDone(p){
 if(!p.atend)return '<div class="ubsbox"><b>Ainda sem atendimento registrado pela UBS.</b>'+(p.status==='recebido'?' A UBS confirmou que recebeu o plano em '+br(p.recebido)+'.':' A UBS ainda não confirmou o recebimento.')+'</div>';
 const a=p.atend;return '<div class="ubsbox"><h3>O que a UBS fez</h3><div><b>'+br(a.data)+'</b> · '+esc(a.prof)+' · '+esc(p.ubs)+'</div><div style="margin-top:6px">'+esc(a.conduta)+'</div>'+(a.prox?'<div class="note" style="margin-top:6px">Próximo acompanhamento: '+br(a.prox)+'</div>':'')+'</div>';
}
function qrInto(el,txt){
 if(!el)return;el.innerHTML='';
 if(window.QRCode){try{new QRCode(el,{text:txt,width:300,height:300,colorDark:'#0b2a5b',colorLight:'#ffffff',correctLevel:QRCode.CorrectLevel.M});return}catch(e){}}
 el.innerHTML='<div style="width:150px;height:150px;display:grid;place-items:center;color:#0b2a5b;font-weight:800;line-height:1.2">'+esc(txt)+'</div>';
}

// Fluxo 1: Hospital
function fieldHTML([k,label,type,extra]){
 const full=type==='area'||type==='list'||extra===1;
 let ctl;
 if(type==='meds')return '<div class="full"><span class="lab">'+label+'</span><div class="medhead"><span>Remédio e dose</span><span>Como tomar e horários</span><span>Situação</span></div><div class="medtab" id="f-'+k+'"></div><button type="button" class="link" id="med-add">+ Adicionar remédio</button></div>';
 if(type==='area'||type==='list')ctl='<textarea id="f-'+k+'"></textarea>';
 else if(type==='sel')ctl='<select id="f-'+k+'">'+extra.map(o=>'<option value="'+o+'">'+(o||'—')+'</option>').join('')+'</select>';
 else if(type==='days')ctl='<select id="f-'+k+'">'+[30,15,7].map(d=>'<option value="'+d+'">'+d+' dias</option>').join('')+'</select>';
 else if(type==='ubs')ctl='<select id="f-'+k+'">'+UBS.map(u=>'<option>'+u+'</option>').join('')+'</select>';
 else ctl='<input id="f-'+k+'"'+(type==='date'?' type="date"':'')+'>';
 return '<div'+(full?' class="full"':'')+'><label for="f-'+k+'">'+label+'</label>'+ctl+'</div>';
}
function formHTML(){
 const rest=FORM.map((s,i)=>({s,i,f:s.f.filter(f=>!ESSK.includes(f[0]))})).filter(x=>x.f.length);
 return '<div class="ess"><div class="ess-h"><span><b>2. O que a UBS precisa para agir</b><small>Confira e ajuste. É isto que a UBS e o paciente veem primeiro.</small></span><span class="cnt" id="cnt-ess"></span></div><div class="row2">'+ESS.map(essField).map(fieldHTML).join('')+'</div></div>'+
  '<details class="fs more" id="f-more"><summary><span>Restante do prontuário <small class="note">· identificação, anamnese, exames, evolução</small></span><span class="cnt" id="cnt-more">importado, opcional</span></summary>'+
  rest.map(({s,i,f})=>'<details class="fs" data-s="'+i+'"><summary><span>'+s.t+'</span><span class="cnt" id="cnt'+i+'"></span></summary><div class="row2">'+f.map(fieldHTML).join('')+'</div></details>').join('')+'</details>';
}
function countForm(){
 const filled=k=>{if(k==='receita')return getMeds().length;const el=document.getElementById('f-'+k);return el&&el.value.trim()};
 FORM.forEach((s,i)=>{const f=s.f.filter(x=>!ESSK.includes(x[0]));const c=document.getElementById('cnt'+i);if(c)c.textContent=f.filter(x=>filled(x[0])).length+' de '+f.length});
 const e=document.getElementById('cnt-ess');if(e)e.textContent=ESSK.filter(filled).length+' de '+ESSK.length;
}
function hospital(){
 const used=S.used||[];
 const disp=INTERNADOS.map((x,i)=>({x,i,ja:used.includes(i)}));
 const g=S.guia&&byId(S.guia);
 const recent=S.pac.slice().sort((a,b)=>b.id-a.id).slice(0,6);
 const count=s=>S.pac.filter(p=>st(p)===s).length;
 const overview='<h2>Continuidade do cuidado</h2><p class="lead">Gere o plano de alta, entregue o QR ao paciente e acompanhe a chegada à UBS.</p><section aria-label="Resumo das altas"><div class="h-stats"><div class="h-stat"><span>Altas registradas</span><b>'+S.pac.length+'</b></div><div class="h-stat"><span>Aguardando UBS</span><b>'+count('enviado')+'</b></div><div class="h-stat"><span>Recebidos pela UBS</span><b>'+count('recebido')+'</b></div><div class="h-stat"><span>Com atendimento</span><b>'+count('atendido')+'</b></div></div></section>';
 const recentList='<div class="h-list-tools"><label class="sr-only" for="h-search">Buscar paciente nas altas</label><input id="h-search" type="search" placeholder="Buscar paciente ou UBS…" autocomplete="off"><label class="sr-only" for="h-filter">Filtrar por situação</label><select id="h-filter"><option value="todos">Todas as situações</option><option value="enviado">Aguardando UBS</option><option value="recebido">Recebidos</option><option value="atendido">Atendidos</option><option value="atrasado">Atrasados</option></select></div><ul class="list" id="h-list">'+recent.map(p=>'<li data-hrow data-status="'+st(p)+'" data-search="'+esc((p.nome+' '+p.ubs+' '+p.diag).toLowerCase())+'"><button data-open="'+p.id+'"><span class="n">'+esc(p.nome)+'</span>'+chip(p)+'<span class="s">Alta '+br(p.alta)+' · '+esc(p.ubs)+'</span></button></li>').join('')+'</ul><p class="empty" id="h-empty" hidden>Nenhuma alta corresponde à busca.</p>';
 let left;
 if(g){
  left='<div class="card plain"><h3>Guia do paciente</h3><p class="note" style="margin-top:0">A UBS de referência já foi avisada.</p><div class="guia"><div class="qr" id="qr"></div><div><div class="note">Código do plano</div><div class="code">'+esc(g.cod)+'</div><div style="font-weight:600;margin-top:6px">'+esc(g.nome)+'</div><div class="note">Leve à '+esc(g.ubs)+' até '+br(g.retorno)+'</div><div class="note" style="margin-top:8px">O QR não contém dados: abre só com login ou com o CPF do paciente, até '+br(g.exp)+'.</div></div></div><p class="note priv">'+AVISO+'</p><div class="acts"><button class="btn" data-send="'+g.id+'">Enviar ao paciente</button><button class="btn sec" data-pdf="'+g.id+'">Baixar PDF</button>'+linkBtn(g)+'<button class="btn sec" data-go="ubs">Ver na UBS</button><button class="link" id="nova" style="margin-left:auto">Nova alta</button></div>'+linkBox(g)+'</div>';
 }else{
  left='<div class="card"><h3>Prontuário de alta</h3><ol class="steps"><li>Escolha o paciente</li><li>Confira o essencial</li><li>Gere o plano e o QR</li></ol><label for="f-int">1. Paciente internado</label><select id="f-int"><option value="">Escolha um paciente…</option>'+disp.map(o=>'<option value="'+o.i+'">'+esc(o.x.nome)+' · '+esc(o.x.diag)+(o.ja?' (já teve alta)':'')+'</option>').join('')+'</select>'+
  '<p class="note" id="imp">Ao escolher, os dados vêm do prontuário do hospital. Nada é redigitado.</p>'+formHTML()+
  '<div class="msg err" id="f-msg"></div><div class="acts"><button class="btn" id="gerar">Gerar plano e QR Code</button></div></div>';
 }
 app.innerHTML=overview+'<div class="cols wide"><div>'+left+'</div><div class="card"><div class="card-heading"><div><span class="eyebrow">ACOMPANHAMENTO</span><h3>Altas recentes</h3><p class="note" style="margin:2px 0 0">Clique num paciente para ver o caminho dele depois da alta.</p></div><span class="count-pill">'+S.pac.length+' pacientes</span></div>'+recentList+'</div></div>';
 const hs=document.getElementById('h-search'),hf=document.getElementById('h-filter');
 const filterRecent=()=>{const q=hs.value.trim().toLowerCase(),status=hf.value;let shown=0;document.querySelectorAll('[data-hrow]').forEach(row=>{const visible=(!q||row.dataset.search.includes(q))&&(status==='todos'||row.dataset.status===status);row.hidden=!visible;if(visible)shown++});document.getElementById('h-empty').hidden=shown!==0};
 hs.addEventListener('input',filterRecent);hf.addEventListener('change',filterRecent);
 if(g)qrInto(document.getElementById('qr'),g.tok);
 const nv=document.getElementById('nova');if(nv)nv.onclick=()=>{S.guia=null;save();render();document.getElementById('f-int')?.focus()};
 const sel=document.getElementById('f-int');
 if(!sel)return;
 countForm();
 const fc=sel.closest('.card');fc.addEventListener('input',countForm);fc.addEventListener('change',countForm);
 setMeds([]);
 document.getElementById('med-add').onclick=()=>{document.getElementById('f-receita').insertAdjacentHTML('beforeend',medRow({m:'',h:'',s:''}));document.querySelector('#f-receita .medrow:last-child .m-m').focus()};
 document.getElementById('f-receita').addEventListener('click',e=>{const x=e.target.closest('.m-x');if(!x)return;x.closest('.medrow').remove();if(!document.querySelector('#f-receita .medrow'))setMeds([]);countForm()});
 const fu=document.getElementById('f-ubs'),ft=document.getElementById('f-ubsTel');ft.value=UBSTEL[fu.value]||'';fu.addEventListener('change',()=>{ft.value=UBSTEL[fu.value]||''});
 document.getElementById('f-conv').value='SUS';countForm();
 sel.onchange=()=>{const x=INTERNADOS[sel.value];if(!x)return;
  for(const [k] of FIELDS){const el=document.getElementById('f-'+k);if(!el||k==='valid')continue;
   if(k==='receita'){setMeds((x.receita||[]).map(normMed));continue}
   const v=k==='retorno'?day(x.ret):k==='agenda'?(x.ag?br(day(x.ag.d))+' às '+x.ag.h+' · '+x.ag.q:''):k==='ubsTel'?UBSTEL[x.ubs]:x[k];el.value=Array.isArray(v)?v.join('\n'):(v||'')}
  countForm();grow();
  document.getElementById('imp').innerHTML='<b>'+esc(x.nome)+'</b> · '+age(x.nasc)+' anos · CNS '+esc(x.cns)+'<br>Dados importados do prontuário <span class="badge">✓ sem redigitar</span>'};
 document.getElementById('gerar').onclick=()=>{const m=document.getElementById('f-msg');
  const val={};for(const [k] of FIELDS){if(k==='receita'){val[k]=getMeds();continue}const el=document.getElementById('f-'+k);const v=el?el.value.trim():'';val[k]=isList(k)?lines(v):v}
  const falta=[['nome','Escolha o paciente'],['diag','Diagnóstico principal'],['retorno','Retorno na UBS até']].filter(([k])=>!val[k]);
  if(falta.length){m.textContent='Falta: '+falta.map(f=>f[1]).join(', ')+'.';const el=falta[0][0]==='nome'?sel:document.getElementById('f-'+falta[0][0]);el.focus();return}
  let cod;do{cod=newCode()}while(S.pac.some(p=>p.cod===cod));
  const p=Object.assign(val,{id:Math.max(0,...S.pac.map(p=>p.id))+1,cod,tok:newTok(),exp:expOf(val.retorno,val.valid),hosp:HOSP,alta:day(0),status:'enviado',log:[]});
  log(p,quemH(),'Plano de alta gerado e UBS avisada','h');
  S.pac.push(p);if(sel.value!==''&&!(S.used||[]).includes(Number(sel.value)))S.used=(S.used||[]).concat(Number(sel.value));S.guia=p.id;save();render()};
}

// Busca ativa: quem procura o paciente que perdeu o retorno, como registra e quando escala
const CANAIS=['Telefone','WhatsApp','Visita domiciliar do ACS'];
const RES={nao:'Não atendeu',invalido:'Telefone ou endereço não encontrado',recusa:'Recusou o retorno',reag:'Contato feito: retorno reagendado'};
const diasAtraso=p=>Math.round((today()-parse(p.retorno))/864e5);
function etapa(p){
 const B=p.busca||[],last=B[B.length-1];
 if(p.status==='enviado'&&!B.length)return {quem:'Gestor',o:'UBS não confirmou o recebimento: cobrar a '+p.ubs};
 if(last&&last.res==='recusa')return {quem:'Equipe da UBS',o:'Recusa registrada: discutir em reunião de equipe e avisar o hospital'};
 if(B.some(b=>b.canal===CANAIS[2]&&b.res!=='reag'))return {quem:'Gestor',o:'Sem contato depois da visita do ACS: acionar hospital e vigilância'};
 if(B.length>=3||diasAtraso(p)>=7)return {quem:'ACS da UBS',o:'Visita domiciliar'};
 if(!B.length)return {quem:'Equipe da UBS',o:'1ª tentativa de contato (telefone ou WhatsApp)'};
 return {quem:'Equipe da UBS',o:'Nova tentativa de contato ('+(B.length+1)+' de 3)'};
}
const REGRA='<details class="regra"><summary>Como funciona a busca ativa</summary><ol><li>Venceu o prazo de retorno: a equipe da UBS tenta contato por telefone ou WhatsApp.</li><li>3 tentativas sem sucesso, ou 7 dias de atraso: visita domiciliar do ACS.</li><li>Sem contato depois da visita: o gestor aciona o hospital e a vigilância.</li><li>UBS que não confirma o recebimento do plano: o gestor cobra a unidade.</li><li>Contato feito: o retorno é reagendado e o prazo volta a contar.</li></ol></details>';
function addBusca(p,b,quem){
 p.busca=(p.busca||[]).concat(b);
 if(b.res==='reag'&&b.agend){p.retOrig=p.retOrig||p.retorno;p.retorno=b.agend;const e=expOf(b.agend,p.valid);if(!p.exp||e>p.exp)p.exp=e;if(p.status==='enviado'){p.status='recebido';p.recebido=day(0)}}
 log(p,quem,'Busca ativa: '+b.canal+' · '+RES[b.res]+(b.res==='reag'?' para '+br(b.agend):''),'b');
}
function buscaHTML(p,edit){
 const B=p.busca||[],late=st(p)==='atrasado';
 if(!late&&!B.length)return '';
 const e=late&&etapa(p);
 const hist=B.length?'<ul class="tent">'+B.map((b,i)=>'<li class="r-'+b.res+'"><b>'+(i+1)+'ª · '+br(b.data)+' · '+esc(b.canal)+'</b><span>'+esc(RES[b.res])+(b.res==='reag'?' para '+br(b.agend):'')+'</span><small class="note">'+esc(b.prof)+(b.obs?' · '+esc(b.obs):'')+'</small></li>').join('')+'</ul>':'<p class="note" style="margin:6px 0 0">Nenhuma tentativa de contato registrada.</p>';
 const form=edit&&late?'<div class="tform"><div class="row2"><div><label for="b-canal">Como tentou</label><select id="b-canal">'+CANAIS.map(c=>'<option>'+c+'</option>').join('')+'</select></div><div><label for="b-res">Resultado</label><select id="b-res">'+Object.entries(RES).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></div><div id="b-agw" hidden><label for="b-ag">Novo retorno em</label><input id="b-ag" type="date" value="'+day(3)+'"></div><div class="full"><label for="b-obs">Observação (opcional)</label><input id="b-obs" placeholder="Ex.: falou com a vizinha, paciente viajou"></div></div><div class="msg err" id="b-msg"></div><div class="acts" style="margin-top:4px"><button class="btn org sm" id="b-reg" type="button">Registrar tentativa</button></div></div>':'';
 return '<div class="busca'+(late?'':' done')+'"><h3>Busca ativa</h3>'+(late?'<div class="next bad"><div><b>Passou do prazo de retorno há '+diasAtraso(p)+' dia'+(diasAtraso(p)>1?'s':'')+'.</b><br>Próximo passo: '+esc(e.o)+' · <b>Responsável:</b> '+esc(e.quem)+'</div></div>':p.retOrig?'<div class="next ok"><div><b>Retorno reagendado para '+br(p.retorno)+'</b> (prazo original '+br(p.retOrig)+').</div></div>':'')+
  '<h4 class="tent-h">Tentativas de contato ('+B.length+')</h4>'+hist+form+REGRA+'</div>';
}

// Fluxo 2: UBS
function ubs(){
 if(!S.user)autoSess('ubs');
 const u=S.user,me=u.nome+' ('+u.ubs+')';
 const fila=S.pac.filter(p=>p.ubs===u.ubs).sort((a,b)=>{const o={atrasado:0,enviado:1,recebido:2,atendido:3};return o[st(a)]-o[st(b)]||a.retorno.localeCompare(b.retorno)});
 // Paciente de outra UBS só abre com justificativa registrada (acesso excepcional)
 if(S.sel.ubs&&byId(S.sel.ubs)?.ubs!==u.ubs&&S.sel.ok!==S.sel.ubs){S.sel.exc={id:S.sel.ubs,how:'pela guia'};S.sel.ubs=null}
 const p=S.sel.ubs&&byId(S.sel.ubs);
 const ex=S.sel.exc&&byId(S.sel.exc.id);
 let det='<div class="card empty">Leia um QR Code ou escolha um paciente da lista para abrir o plano de alta.</div>';
 if(ex){
  det='<div class="card plain"><div class="alert"><b>Paciente de outra unidade.</b> Este plano é referenciado à '+esc(ex.ubs)+'. Pela LGPD, o acesso fica restrito à UBS de referência. Para abrir mesmo assim, informe o motivo: ele fica registrado no histórico e visível ao gestor.</div><label for="x-mot">Motivo do acesso</label><textarea id="x-mot" placeholder="Ex.: paciente mudou de endereço e procurou esta UBS"></textarea><div class="msg err" id="x-msg"></div><div class="acts"><button class="btn" id="x-ok">Abrir com justificativa</button><button class="btn sec" id="x-no">Cancelar</button></div></div>';
 }else if(p){
  let act='';
  if(p.status==='enviado')act='<div class="acts"><button class="btn" id="conf">Confirmar recebimento</button></div>';
  else if(p.status==='recebido')act='<div class="card plain" style="margin-top:16px"><h3>Registrar atendimento</h3><div class="row2"><div><label for="a-data">Data</label><input id="a-data" type="date" value="'+day(0)+'"></div><div><label for="a-prox">Próximo acompanhamento</label><input id="a-prox" type="date" value="'+day(30)+'"></div></div><label for="a-cond">O que foi feito</label><textarea id="a-cond" placeholder="Ex.: PA 130x80, medicação conferida, curativo realizado"></textarea><div class="msg err" id="a-msg"></div><div class="acts"><button class="btn org" id="reg">Salvar atendimento</button></div></div>';
  const prox=p.status==='enviado'?'<div class="next"><div><b>Próximo passo:</b> confirme que a UBS recebeu o plano.</div><button class="btn sm" id="conf2">Confirmar recebimento</button></div>':p.status==='recebido'?'<div class="next"><div><b>Próximo passo:</b> registre o atendimento quando o paciente vier.</div><button class="btn sm org" id="ir-reg">Registrar atendimento</button></div>':'<div class="next ok"><div><b>Tudo certo:</b> atendimento registrado em '+br(p.atend.data)+'.</div></div>';
  det='<div class="card plain">'+(p.ubs!==u.ubs?'<div class="alert">Este paciente é referenciado à <b style="color:inherit">'+esc(p.ubs)+'</b>. O acesso foi registrado.</div>':'')+head(p)+prox+buscaHTML(p,true)+pdfBtn(p)+plan(p)+(p.atend?ubsDone(p):'')+act+'<div class="sec2" style="margin-top:18px"><h4>Histórico e acessos</h4>'+timeline(p)+'</div></div>';
 }
 app.innerHTML='<h2>'+esc(u.ubs)+'</h2><p class="lead">Abra o plano, confirme o recebimento e registre o atendimento.</p><div class="cols"><div><div class="card"><h3>Abrir plano de alta</h3><label for="q-cod">Código da guia ou link recebido</label><div style="display:flex;gap:8px"><input id="q-cod" placeholder="AC-XXXX-XXXX ou cole o link" autocomplete="off"><button class="btn" id="q-ok">Abrir</button></div><label for="q-img">Ou envie uma foto do QR Code</label><input id="q-img" type="file" accept="image/*"><div class="msg" id="q-msg"></div><p class="note">Também aceita cartão SUS ou nome, só para pacientes desta UBS.</p></div>'+
  '<div class="card"><h3>Pacientes encaminhados ('+fila.length+')</h3>'+(fila.length?'<ul class="list">'+fila.map(x=>'<li><button data-sel="'+x.id+'" class="'+(p&&p.id===x.id?'sel':'')+'"><span class="n">'+esc(x.nome)+'</span>'+chip(x)+'<span class="s">'+esc(x.diag)+' · retorno até '+br(x.retorno)+'</span></button></li>').join('')+'</ul>':'<p class="empty">Nenhum encaminhamento para esta UBS.</p>')+'</div>'+
  '</div><div>'+det+'</div></div>';
 const open=(q,how)=>{const m=document.getElementById('q-msg');m.className='msg err';
  const lk=String(q).match(/#k=([A-Za-z0-9._-]+)/);if(lk){q=lk[1];how='pelo link compartilhado'}
  const b=bloqueio();if(b){m.textContent='Muitas tentativas erradas. Tente de novo em '+b+' min.';return}
  if(!q.trim())return;
  const r=porChave(q);
  if(r.p&&!r.err){S.sel.ok=null;
   if(r.p.ubs===u.ubs){log(r.p,me,'Abriu o plano '+how,'a');S.sel.ubs=r.p.id;S.sel.exc=null}
   else{S.sel.exc={id:r.p.id,how};S.sel.ubs=null}
   save();render();return}
  // Busca por cartão SUS ou nome: só entre os pacientes desta UBS
  const s=q.trim().toUpperCase(),d=s.replace(/\D/g,'');
  const f=(d.length>=6&&fila.find(x=>x.cns.replace(/\D/g,'')===d))||(!d&&s.length>=3&&fila.find(x=>x.nome.toUpperCase().includes(s)));
  if(f){log(f,me,'Abriu o plano pela busca','a');S.sel.ubs=f.id;S.sel.exc=null;S.sel.ok=null;save();render();return}
  if(r.err&&r.err!=='nao')log(r.p,me,'Tentou abrir com código '+r.err,'a');
  falhou();m.textContent=ERRO[r.err]||ERRO.nao};
 document.getElementById('q-ok').onclick=()=>open(document.getElementById('q-cod').value,'pelo código');
 document.getElementById('q-cod').onkeydown=e=>{if(e.key==='Enter')open(e.target.value,'pelo código')};
 document.getElementById('q-img').onchange=e=>{const file=e.target.files[0],m=document.getElementById('q-msg');if(!file)return;
  if(!window.jsQR){m.className='msg err';m.textContent='Leitor de imagem indisponível. Digite o código.';return}
  const img=new Image();img.onload=()=>{const c=document.createElement('canvas');const k=Math.min(1,1000/Math.max(img.width,img.height));c.width=img.width*k;c.height=img.height*k;const x=c.getContext('2d');x.drawImage(img,0,0,c.width,c.height);const r=jsQR(x.getImageData(0,0,c.width,c.height).data,c.width,c.height);URL.revokeObjectURL(img.src);
   if(r&&r.data)open(r.data,'pelo QR Code');else{m.className='msg err';m.textContent='Não consegui ler o QR nesta imagem. Tente outra foto ou digite o código.'}};
  img.src=URL.createObjectURL(file)};
 if(linkPend){const k=linkPend;linkPend=null;open(k,'pelo link compartilhado')}
 const xo=document.getElementById('x-ok');if(xo)xo.onclick=()=>{const mot=document.getElementById('x-mot').value.trim();
  if(mot.length<10){document.getElementById('x-msg').textContent='Descreva o motivo (pelo menos 10 caracteres).';return}
  log(ex,me,'Acesso excepcional '+S.sel.exc.how+'. Motivo: '+mot,'a');S.sel.ubs=ex.id;S.sel.ok=ex.id;S.sel.exc=null;save();render()};
 const xn=document.getElementById('x-no');if(xn)xn.onclick=()=>{S.sel.exc=null;save();render()};
 const c2=document.getElementById('conf2');if(c2)c2.onclick=()=>document.getElementById('conf').click();
 const ir=document.getElementById('ir-reg');if(ir)ir.onclick=()=>{const a=document.getElementById('a-cond');a.scrollIntoView({behavior:'smooth',block:'center'});a.focus({preventScroll:true})};
 const br_=document.getElementById('b-res');if(br_)br_.onchange=()=>{document.getElementById('b-agw').hidden=br_.value!=='reag'};
 const bg=document.getElementById('b-reg');if(bg)bg.onclick=()=>{const res=br_.value,ag=document.getElementById('b-ag').value;
  if(res==='reag'&&(!ag||ag<day(0))){document.getElementById('b-msg').textContent='Informe a nova data de retorno (hoje ou depois).';return}
  addBusca(p,{data:day(0),prof:u.nome,canal:document.getElementById('b-canal').value,res,agend:res==='reag'?ag:null,obs:document.getElementById('b-obs').value.trim()},me);save();render();toast('Tentativa registrada. O gestor e o hospital já veem.')};
 const cf=document.getElementById('conf');if(cf)cf.onclick=()=>{p.status='recebido';p.recebido=day(0);log(p,me,'Confirmou recebimento','o');save();render()};
 const rg=document.getElementById('reg');if(rg)rg.onclick=()=>{const c=document.getElementById('a-cond').value.trim();if(!c){document.getElementById('a-msg').textContent='Descreva o que foi feito no atendimento.';return}
  p.status='atendido';p.atend={data:document.getElementById('a-data').value||day(0),prof:u.nome,conduta:c,prox:document.getElementById('a-prox').value};log(p,me,'Registrou atendimento','o');save();render()};
}

// Fluxo 3: Gestor
// Indicadores do gestor: período pela data da alta, com numerador, denominador e definição
const PERIODOS=[[7,'7 dias'],[30,'30 dias'],[90,'90 dias'],[0,'Tudo']];
function indicadores(P){
 const venc=P.filter(p=>parse(p.retorno)<today());
 const at=venc.filter(p=>p.atend);
 const noPrazo=at.filter(p=>p.atend.data<=(p.retOrig||p.retorno));
 const conf=P.filter(p=>p.status!=='enviado');
 const atr=P.filter(p=>st(p)==='atrasado');
 const aguard=P.filter(p=>!p.atend&&parse(p.retorno)>=today());
 return {N:P.length,venc,at,noPrazo,conf,atr,aguard};
}
const pct=(a,b)=>b?Math.round(a/b*100)+'%':'—';
function kpi(cls,val,lbl,den,def){return '<div class="kpi'+(cls?' '+cls:'')+'"><b>'+val+'</b><span>'+lbl+'</span><small class="den">'+den+'</small><small class="def">'+def+'</small></div>'}
function gestor(){
 const per=S.periodo??30,ini=per?day(-per):null;
 const P=S.pac.filter(p=>!ini||p.alta>=ini);
 const I=indicadores(P),atr=I.atr.length;
 const col={atendido:'var(--ok)',recebido:'var(--warn)',enviado:'var(--brand)',atrasado:'var(--bad)'};
 const ord=['atendido','recebido','enviado','atrasado'];
 const bars=UBS.map(u=>{const L=P.filter(p=>p.ubs===u);const n=L.length||1;const iu=indicadores(L);return '<div class="br"><span>'+u+'</span><div class="stack">'+ord.map(s=>{const k=L.filter(p=>st(p)===s).length;return k?'<i title="'+LBL[s]+': '+k+'" style="width:'+(k/n*100)+'%;background:'+col[s]+'"></i>':''}).join('')+'</div><span class="d" style="text-align:right" title="Atendidos entre os pacientes com prazo vencido">'+iu.at.length+'/'+iu.venc.length+'</span></div>'}).join('');
 const late=S.pac.filter(p=>st(p)==='atrasado');
 const f=S.filtro||'todos';
 const rows=P.filter(p=>f==='todos'||st(p)===f).sort((a,b)=>a.retorno.localeCompare(b.retorno));
 const dias=p=>Math.round((today()-parse(p.retorno))/864e5);
 const V=I.venc.length;
 app.innerHTML='<h2>'+(atr?atr+' paciente'+(atr>1?'s passaram':' passou')+' do prazo de retorno sem atendimento':'Todos os retornos dentro do prazo')+'</h2>'+
 '<div class="periodo"><div class="filters" role="group" aria-label="Período">'+PERIODOS.map(([d,l])=>'<button data-per="'+d+'" class="'+(per===d?'on':'')+'" aria-pressed="'+(per===d)+'">'+l+'</button>').join('')+'</div><p class="note" style="margin:0"><b>Período:</b> '+(ini?'altas de '+br(ini)+' a '+br(day(0)):'todas as altas registradas')+' · '+I.N+' alta'+(I.N===1?'':'s')+' · situação em '+br(day(0))+'</p></div>'+
 '<div class="kpis">'+
  kpi('ok',pct(I.at.length,V),'Retorno com atendimento na UBS',I.at.length+' de '+V+' com prazo vencido','Pacientes cujo prazo de retorno já venceu e que têm atendimento registrado pela UBS.')+
  kpi('',pct(I.noPrazo.length,V),'Atendidos dentro do prazo original',I.noPrazo.length+' de '+V+' com prazo vencido','Atendimento registrado até a data de retorno definida na alta (antes de qualquer reagendamento).')+
  kpi('',pct(I.conf.length,I.N),'Plano recebido pela UBS',I.conf.length+' de '+I.N+' altas do período','A UBS confirmou o recebimento ou já registrou o atendimento.')+
  kpi('bad',atr,'Atrasados, em busca ativa',atr+' de '+V+' com prazo vencido','Prazo de retorno vencido e sem atendimento registrado.')+
 '</div>'+
 '<p class="note kpinote">'+I.aguard.length+' paciente'+(I.aguard.length===1?' ainda está':'s ainda estão')+' dentro do prazo e sem atendimento: não entram nas taxas até o prazo vencer.'+(V&&V<10?' <b>Base pequena ('+V+' com prazo vencido):</b> cada paciente muda a taxa em '+Math.round(100/V)+' pontos; interprete com cuidado.':'')+'</p>'+
 (late.length?'<div class="card plain busca-g"><h3>Busca ativa</h3><p class="note" style="margin:0 0 8px">Quem perdeu o retorno, o que já foi tentado e quem faz o próximo passo. Lista todos os atrasados, de qualquer período.</p><div class="tw"><table class="st2"><thead><tr><th>Paciente</th><th>UBS</th><th>Atraso</th><th>Tentativas</th><th>Próximo passo</th><th>Responsável</th></tr></thead><tbody>'+
  late.sort((a,b)=>dias(b)-dias(a)).map(p=>{const e=etapa(p),B=p.busca||[],l=B[B.length-1];return '<tr data-id="'+p.id+'"><td data-l="Paciente"><b>'+esc(p.nome)+'</b></td><td data-l="UBS">'+esc(p.ubs)+'</td><td class="d" data-l="Atraso">'+dias(p)+' dia'+(dias(p)>1?'s':'')+'</td><td data-l="Tentativas">'+B.length+(l?'<br><span class="note">'+esc(l.canal)+': '+esc(RES[l.res])+'</span>':'')+'</td><td data-l="Próximo passo">'+esc(e.o)+'</td><td data-l="Responsável"><b>'+esc(e.quem)+'</b></td></tr>'}).join('')+
  '</tbody></table></div>'+REGRA+'</div>':'')+
 '<div class="cols"><div class="card"><h3>Atendimentos por UBS</h3><p class="note" style="margin:0 0 6px">Barra: situação das altas do período. Número: atendidos / pacientes com prazo vencido.</p><div class="legend">'+ord.map(s=>'<span><i style="background:'+col[s]+'"></i>'+LBL[s]+'</span>').join('')+'</div><div class="bars">'+bars+'</div></div>'+
 '<div class="card plain"><h3>Pacientes</h3><div class="filters">'+[['todos','Todos'],['atrasado','Atrasados'],['enviado','Aguardando UBS'],['recebido','Recebidos'],['atendido','Atendidos']].map(([k,l])=>'<button data-f="'+k+'" class="'+(f===k?'on':'')+'">'+l+'</button>').join('')+'</div><div class="tw"><table class="st2"><thead><tr><th>Paciente</th><th>UBS</th><th>Alta</th><th>Retorno até</th><th>Situação</th></tr></thead><tbody>'+
 (rows.length?rows.map(p=>'<tr data-id="'+p.id+'"><td data-l="Paciente"><b>'+esc(p.nome)+'</b></td><td data-l="UBS">'+esc(p.ubs)+'</td><td class="d" data-l="Alta">'+br(p.alta)+'</td><td class="d" data-l="Retorno até">'+br(p.retorno)+'</td><td data-l="Situação">'+chip(p)+'</td></tr>').join(''):'<tr><td colspan="5" class="empty">Nenhum paciente nesta situação.</td></tr>')+'</tbody></table></div></div></div>';
}

// Fluxo 4: Retorno
// Situação do código de acesso, com revogação e emissão de código novo
function acesso(p){
 const r=porChave(p.cod).err;
 const sit=r==='revogado'?'<b style="color:var(--bad)">Revogado em '+br(p.revog)+'</b>':r==='vencido'?'<b style="color:var(--bad)">Vencido em '+br(p.exp)+'</b>':'Válido até '+br(p.exp);
 return '<div class="sec2"><h4>Código de acesso do QR</h4><div style="font-size:14px">'+esc(p.cod)+' · '+sit+'</div><p class="note" style="margin:4px 0 0">Revogue se a guia foi perdida ou exposta. O plano continua na lista da UBS de referência.</p><div class="acts">'+(r?'':'<button class="btn sec sm" id="c-rev">Revogar código</button>')+'<button class="btn sec sm" id="c-novo">Gerar novo código</button></div></div>';
}
function retorno(){
 const p=S.sel.retorno&&byId(S.sel.retorno);
 app.innerHTML='<h2>Paciente voltou ao hospital</h2><p class="lead">Veja o que a UBS fez depois da alta.</p><div class="cols"><div><div class="card"><label for="r-q" style="margin-top:0">QR, código, cartão SUS ou nome</label><div style="display:flex;gap:8px"><input id="r-q" placeholder="Ex.: AC-7K3M-Q8TD ou Maria"><button class="btn" id="r-ok">Buscar</button></div><div class="msg err" id="r-msg"></div></div><div class="card"><h3>Altas recentes</h3><ul class="list">'+S.pac.slice().sort((a,b)=>b.alta.localeCompare(a.alta)).map(x=>'<li><button data-ret="'+x.id+'" class="'+(p&&p.id===x.id?'sel':'')+'"><span class="n">'+esc(x.nome)+'</span>'+chip(x)+'<span class="s">'+esc(x.cod)+' · alta '+br(x.alta)+'</span></button></li>').join('')+'</ul></div></div><div>'+
 (p?'<div class="card plain">'+head(p)+pdfBtn(p)+acesso(p)+ubsDone(p)+buscaHTML(p,false)+'<details class="sec2"><summary style="cursor:pointer;font-weight:700">Plano da última alta</summary>'+plan(p)+'</details><div class="sec2" style="margin-top:18px"><h4>Caminho do paciente</h4>'+timeline(p)+'</div></div>':'<div class="card empty">Busque o paciente para ver a última alta e o que a UBS registrou.</div>')+'</div></div>';
 const go=()=>{const q=document.getElementById('r-q').value.trim(),s=q.toUpperCase(),d=s.replace(/\D/g,'');
  const f=S.pac.find(x=>x.tok===q||x.cod===normCod(q))||(d.length>=6&&S.pac.find(x=>x.cns.replace(/\D/g,'')===d))||(!d&&s.length>=3&&S.pac.find(x=>x.nome.toUpperCase().includes(s)));
  if(!f){document.getElementById('r-msg').textContent='Nenhum paciente encontrado.';return}
  log(f,'Pronto-socorro ('+HOSP+')','Consultou a última alta no retorno','a');S.sel.retorno=f.id;save();render()};
 document.getElementById('r-ok').onclick=go;
 const rv=document.getElementById('c-rev');if(rv)rv.onclick=()=>{p.revog=day(0);log(p,'Pronto-socorro ('+HOSP+')','Revogou o código de acesso','h');save();render();toast('Código revogado. O QR antigo não abre mais o plano.')};
 const nv=document.getElementById('c-novo');if(nv)nv.onclick=()=>{let c;do{c=newCode()}while(S.pac.some(x=>x.cod===c));
  p.cod=c;p.tok=newTok();p.revog=null;p.exp=parse(p.retorno)<today()?day(Number(p.valid)||VALID):expOf(p.retorno,p.valid);
  log(p,'Pronto-socorro ('+HOSP+')','Gerou novo código de acesso (o anterior deixou de valer)','h');save();render();toast('Novo código: '+c+'. Baixe o PDF com o QR novo.')};
 document.getElementById('r-q').onkeydown=e=>{if(e.key==='Enter')go()};
}

function render(){if(!logado(view))autoSess(view);nav();({hospital,ubs,gestor,retorno})[view]();tourMark();}
function setView(v){view=v;if(location.hash!=='#'+v)history.replaceState(null,'','#'+v);render();window.scrollTo({top:0})}

document.addEventListener('click',e=>{
 const t=e.target.closest('[data-v],[data-go],[data-open],[data-sel],[data-ret],[data-f],[data-per]');if(!t)return;
 if(t.dataset.v)setView(t.dataset.v);
 else if(t.dataset.go){const g=byId(S.guia);S.sel.ubs=g?g.id:null;S.sel.exc=null;S.sel.ok=null;if(g){S.user={ubs:g.ubs,nome:S.user&&S.user.ubs===g.ubs?S.user.nome:PERFIS.ubs.nome};S.sess={perfil:'ubs',nome:S.user.nome,unidade:g.ubs}}
  if(g&&S.user)log(g,S.user.nome+' ('+S.user.ubs+')','Abriu o plano pela guia','a');save();setView(t.dataset.go)}
 else if(t.dataset.open){S.sel.retorno=Number(t.dataset.open);save();setView('retorno')}
 else if(t.dataset.sel){const p=byId(Number(t.dataset.sel));log(p,S.user.nome+' ('+S.user.ubs+')','Abriu o plano pela lista da UBS','a');S.sel.ubs=p.id;save();render()}
 else if(t.dataset.ret){S.sel.retorno=Number(t.dataset.ret);save();render()}
 else if(t.dataset.f){S.filtro=t.dataset.f;save();render()}
 else if(t.dataset.per!==undefined){S.periodo=Number(t.dataset.per);save();render()}
});
window.addEventListener('hashchange',()=>{if(lerLink()){view='ubs';render();return}const h=location.hash.slice(1);if(VIEWS.some(v=>v.id===h)&&h!==view){view=h;render()}});
// Reiniciar: volta aos dados de exemplo e à primeira tela
function restart(){
 S={pac:seed(),user:null,used:[],sel:{},guia:null,filtro:'todos'};save();
 if(ti>=0)tourEnd();
 setView('hospital');
 const b=document.getElementById('restart');
 if(b){b.textContent='Reiniciado';b.disabled=true;setTimeout(()=>{b.textContent='Reiniciar';b.disabled=false},1500)}
}
document.getElementById('restart').onclick=restart;

// PDF do plano de alta (prontuário resumido) com QR Code
// Link para trocar entre profissionais: mesmo token aleatório do QR, abre só com login
const linkOf=p=>location.origin+location.pathname+'#k='+p.tok;
const linkBtn=(p,c)=>'<button class="btn sec'+(c||'')+'" type="button" data-link="'+p.id+'">Copiar link para outro profissional</button>';
const linkBox=p=>'<details class="linkbox" id="ld-'+p.id+'"><summary>Ver o link</summary><label class="sr-only" for="lk-'+p.id+'">Link do plano</label><input id="lk-'+p.id+'" readonly value="'+esc(linkOf(p))+'" onfocus="this.select()"><p class="note" style="margin:4px 0 0">Sem dados do paciente no link. Abre só com login profissional e cada acesso fica registrado. Vale até '+br(p.exp)+'.</p></details>';
const pdfBtn=p=>'<div class="acts" style="margin-top:12px"><button class="btn sec sm" data-pdf="'+p.id+'">Baixar PDF do plano</button>'+linkBtn(p,' sm')+'</div>'+linkBox(p);
function toast(msg){const t=document.getElementById('toast');if(!t)return;t.textContent=msg;t.hidden=false;clearTimeout(toast.h);toast.h=setTimeout(()=>{t.hidden=true},2600)}
function qrPng(txt){
 if(!window.QRCode)return null;
 const box=document.createElement('div');
 try{new QRCode(box,{text:txt,width:256,height:256,colorDark:'#000000',colorLight:'#ffffff',correctLevel:QRCode.CorrectLevel.M})}catch(e){return null}
 const c=box.querySelector('canvas');return c?c.toDataURL('image/png'):null;
}
function buildPdf(p){
 const {jsPDF}=window.jspdf;const d=new jsPDF({unit:'mm',format:'a4',compress:true});
 const L=18,R=192,W=R-L,INK=[22,24,27],GRAY=[107,112,120];
 let y=22;
 const ensure=h=>{if(y+h>278){d.addPage();y=22}};
 const txt=(s,size,style,color,x,w)=>{d.setFont('helvetica',style||'normal');d.setFontSize(size||10);d.setTextColor(...(color||INK));const lh=(size||10)*0.45;for(const l of d.splitTextToSize(String(s),w||W)){ensure(lh);d.text(l,x||L,y);y+=lh}};
 const clean=l=>l.replace(/ \((um|uma) por linha\)/,'');
 // Campo: rótulo à esquerda, valor à direita (lista vira tópicos)
 const field=(k,v,w)=>{d.setFont('helvetica','normal');d.setFontSize(10);
  const need=(Array.isArray(v)?v.reduce((h,it)=>h+d.splitTextToSize(String(it),w-45).length*4.5+.6,0):d.splitTextToSize(String(v),w-42).length*4.5)+2;
  ensure(Math.min(need,240));
  d.setFontSize(8.5);d.setTextColor(...GRAY);
  const lab=d.splitTextToSize(k,38);d.text(lab,L,y);const top=y;
  if(Array.isArray(v))v.forEach((it,j)=>{const y0=y;txt(it,10,'normal',INK,L+45,w-45);d.setFillColor(...INK);d.circle(L+42.5,y0-1.2,.55,'F');if(j<v.length-1)y+=.6});
  else txt(v,10,'normal',INK,L+42,w-42);
  y=Math.max(y,top+lab.length*3.6+.8)+1.6};
 const title=t=>{ensure(24);y+=2;txt(t,11.5,'bold');y+=1.5};
 // Cabeçalho com QR Code
 txt('Prontuário de alta',20,'bold');y+=1;
 txt(p.hosp+'  ·  contrarreferência para '+p.ubs,10,'normal',GRAY,L,W-50);
 const qr=qrPng(p.tok);
 if(qr)d.addImage(qr,'PNG',R-40,14,40,40,undefined,'FAST');
 d.setFont('helvetica','bold');d.setFontSize(12);d.setTextColor(...INK);d.text(p.cod,R-20,qr?60:30,{align:'center'});
 d.setFont('helvetica','normal');d.setFontSize(7.5);d.setTextColor(...GRAY);d.text('Sem dados no QR · abre só com login',R-20,qr?64:34,{align:'center'});d.text('Válido até '+br(p.exp),R-20,qr?67.5:37.5,{align:'center'});
 y=Math.max(y+3,36);
 // Seções do prontuário padrão (a 1ª ao lado do QR, mais estreita)
 FORM.slice(0,8).forEach((s,i)=>{
  const fs=s.f.filter(([k])=>has(p[k]));if(!fs.length)return;
  title((i+1)+'. '+s.t);
  for(const [k,label] of fs){const v=vOf(p,k);field(clean(label),k==='nasc'?br(v)+'  ('+age(v)+' anos)':v,i===0?W-50:W)}
  if(i===0){y=Math.max(y,70)}
 });
 title('9. Encaminhamento para a UBS');
 field('Data da alta',br(p.alta),W);field('UBS de referência',p.ubs,W);field('Retorno na UBS até',br(p.retorno),W);if(has(p.agenda))field('Consulta marcada',p.agenda,W);if(UBSLOC[p.ubs])field('Local da UBS',UBSLOC[p.ubs],W);field('Telefone da UBS',p.ubsTel||UBSTEL[p.ubs]||'—',W);field('Dúvidas sobre a internação',p.hosp+' · '+HOSPTEL,W);
 if(p.atend){const a=p.atend;title('Registro da UBS');field('Data',br(a.data)+' · '+a.prof,W);field('O que foi feito',a.conduta,W);if(a.prox)field('Próximo acompanhamento',br(a.prox),W)}
 // Aviso de privacidade ao paciente (LGPD, art. 9º)
 title('Seus dados');txt(AVISO,9,'normal',GRAY);
 // Rodapé em todas as páginas
 const n=d.getNumberOfPages(),gen=now();
 for(let i=1;i<=n;i++){d.setPage(i);d.setDrawColor(220,222,226);d.setLineWidth(.3);d.line(L,284,R,284);d.setFont('helvetica','normal');d.setFontSize(7.5);d.setTextColor(...GRAY);
  d.text('Protótipo Conecta Alta · dados fictícios · documento com dados de saúde: guarde com cuidado',L,288.5);
  d.text('Código '+p.cod+' · gerado em '+br(gen.slice(0,10))+' '+gen.slice(11)+' · página '+i+' de '+n,R,288.5,{align:'right'})}
 return d.output('blob');
}
async function savePdf(p,btn){
 if(!p)return;
 if(!window.jspdf){toast('Gerador de PDF indisponível: verifique a internet.');return}
 let blob;try{blob=buildPdf(p)}catch(e){toast('Não foi possível gerar o PDF.');return}
 const name='plano-de-alta-'+p.cod+'.pdf';
 if(btn)btn.disabled=true;
 try{
  const dl=window.claude?.use?await window.claude.use('downloads'):undefined;
  if(dl){await dl.save({filename:name,data:blob});toast('PDF salvo: '+name)}
  else if(dl===null){toast('Download indisponível nesta visualização.')}
  else{const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);toast('PDF gerado: '+name)}
 }catch(e){toast(e&&e.code==='declined'?'Download cancelado.':'Não foi possível salvar o PDF aqui.')}
 finally{if(btn)btn.disabled=false}
}
function copiar(el){
 const viaExec=()=>{const d=el.closest('details'),was=d&&d.open;if(d)d.open=true;el.focus();el.select();let ok=false;try{ok=document.execCommand('copy')}catch(e){}if(d&&!was&&ok)d.open=false;return ok?Promise.resolve():Promise.reject()};
 if(navigator.clipboard&&window.isSecureContext)return navigator.clipboard.writeText(el.value).catch(viaExec);
 return viaExec();
}
document.addEventListener('click',e=>{const t=e.target.closest('[data-link]');if(!t)return;const p=byId(Number(t.dataset.link));if(!p)return;
 const r=porChave(p.tok).err;if(r){toast(r==='revogado'?'Código revogado. Gere um novo código antes de compartilhar.':'Código vencido. Gere um novo código antes de compartilhar.');return}
 const quem=view==='ubs'&&S.user?S.user.nome+' ('+S.user.ubs+')':'Pronto-socorro ('+HOSP+')';
 const el=document.getElementById('lk-'+p.id);
 copiar(el).then(()=>{log(p,quem,'Copiou o link do plano para outro profissional','a');save();toast('Link copiado. Abre só com login profissional, até '+br(p.exp)+'.')},
  ()=>{document.getElementById('ld-'+p.id).open=true;el.focus();el.select();toast('Link selecionado. Copie com Ctrl+C.')})});
document.addEventListener('click',e=>{const t=e.target.closest('[data-pdf]');if(t)savePdf(byId(Number(t.dataset.pdf)),t)});
window.claude?.use?.('downloads');

// Enviar ao paciente (e-mail ou WhatsApp) e visão do paciente no celular
// LGPD: a mensagem leva só o primeiro nome, o código e a UBS, sem dados clínicos.
const dlg=document.getElementById('dlg');
const first=p=>String(p.nome||'').split(' ')[0];
const msgTxt=p=>'Olá, '+first(p)+'. Seu plano de alta do '+p.hosp+' está pronto. Código: '+p.cod+'. Leve a guia à '+p.ubs+' até '+br(p.retorno)+'. Para abrir o plano no celular, confirme seu CPF.';
const waNum=t=>{const d=String(t||'').replace(/\D/g,'');return d?(d.length<=11?'55'+d:d):''};
let dlgCh='email';
function showDlg(){if(dlg.open)return;if(ti>=0)dlg.show();else dlg.showModal()}
function openSend(p){
 const em=dlgCh==='email';
 const to=em?'':esc(p.tel||'');
 dlg.innerHTML='<button class="x" type="button" data-close aria-label="Fechar">×</button><h3 id="dlg-h">Enviar ao paciente</h3><p class="note" style="margin:0">'+esc(p.nome)+' · código <b style="font-family:var(--mono)">'+esc(p.cod)+'</b></p>'+
  '<div class="seg" role="group" aria-label="Canal de envio"><button type="button" data-ch="email" aria-pressed="'+em+'">E-mail</button><button type="button" data-ch="whats" aria-pressed="'+!em+'">WhatsApp</button></div>'+
  '<label for="s-to">'+(em?'E-mail do paciente':'WhatsApp do paciente')+'</label><input id="s-to" '+(em?'type="email" placeholder="nome@exemplo.com.br"':'inputmode="tel"')+' value="'+to+'" autocomplete="off">'+
  '<label for="s-msg">Mensagem</label><textarea id="s-msg" rows="4">'+esc(msgTxt(p))+'</textarea><p class="note" style="margin:6px 0 0">A mensagem não leva dados clínicos. Anexe o PDF da guia, se quiser.</p>'+
  '<p class="sendhow"><b>O Conecta Alta não envia sozinho.</b> O botão abre '+(em?'o seu e-mail':'o WhatsApp')+' com a mensagem pronta; você confere e toca em enviar lá.</p><div class="msg err" id="s-err"></div>'+
  '<div class="acts" style="margin-top:12px"><button class="btn" type="button" id="s-go">'+(em?'Abrir e-mail para enviar':'Abrir WhatsApp para enviar')+'</button><button class="btn sec" type="button" data-patient="'+p.id+'">Ver como o paciente</button></div>';
 dlg.dataset.id=p.id;
 showDlg();
 document.getElementById('s-go').onclick=()=>{
  const to=document.getElementById('s-to').value.trim(),body=document.getElementById('s-msg').value,err=document.getElementById('s-err');
  let url;
  if(dlgCh==='email'){if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)){err.textContent='Digite um e-mail válido.';return}
   url='mailto:'+encodeURIComponent(to)+'?subject='+encodeURIComponent('Seu plano de alta — '+p.hosp)+'&body='+encodeURIComponent(body)}
  else{const n=waNum(to);if(n.length<12){err.textContent='Digite o WhatsApp com DDD.';return}
   url='https://wa.me/'+n+'?text='+encodeURIComponent(body)}
  window.open(url,'_blank','noopener');sendConfirm(p,dlgCh)};
}
// Depois de abrir o app, quem envia confirma: o histórico só diz "enviou" quando a pessoa confirma
function sendConfirm(p,ch){
 const nome=ch==='email'?'e-mail':'WhatsApp';
 log(p,quemH(),'Abriu o '+nome+' para enviar o plano ao paciente','h');save();
 dlg.innerHTML='<button class="x" type="button" data-close aria-label="Fechar">×</button><h3 id="dlg-h">Você concluiu o envio?</h3><p class="note" style="margin:0">Abrimos o '+nome+' com a mensagem para '+esc(first(p))+'. O envio acontece lá, não aqui.</p>'+
  '<div class="acts" style="margin-top:16px"><button class="btn" type="button" id="s-yes">Sim, enviei</button><button class="btn sec" type="button" id="s-no">Não consegui enviar</button><button class="link" type="button" data-send="'+p.id+'">Abrir de novo</button></div>';
 document.getElementById('s-yes').onclick=()=>{log(p,quemH(),'Confirmou o envio do plano ao paciente por '+nome,'h');save();dlg.close();toast('Envio por '+nome+' registrado no histórico.')};
 document.getElementById('s-no').onclick=()=>{log(p,quemH(),'Envio por '+nome+' não concluído: entregar a guia impressa','h');save();dlg.close();toast('Registrado. Entregue a guia impressa (Baixar PDF) ao paciente.')};
}
function openPatient(p,ok){
 const li=a=>a&&a.length?'<ul>'+a.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'';
 const top='<div class="phone-top"><span class="mark"><img src="assets/conecta-alta-mark.svg" alt=""></span><div><b>Conecta Alta</b><small>Meu próximo passo</small></div></div>';
 let body;
 if(!ok){
  body='<span class="pill">Acesso protegido</span><h3 style="margin:10px 0 4px">Confirme seu CPF para ver o plano</h3><p class="note" style="margin:0">O QR não contém dados de saúde. Ele só abre o plano depois que você confirma quem é.</p><label for="p-cpf">CPF</label><input id="p-cpf" inputmode="numeric" placeholder="000.000.000-00" autocomplete="off"><div class="msg err" id="p-err"></div><div class="acts" style="margin-top:8px"><button class="btn" type="button" id="p-ok" style="width:100%">Abrir meu plano</button></div><p class="note priv">'+AVISO+'</p>';
 }else{
  body='<h3 style="margin:0">Olá, '+esc(first(p))+'</h3><p class="note" style="margin:0 0 10px">Alta em '+br(p.alta)+' · '+esc(p.hosp)+'</p><div class="next"><small>PRÓXIMO PASSO</small><b>'+(has(p.agenda)?'Consulta na '+esc(ubsNome(p.ubs))+': '+esc(p.agenda):'Vá à '+esc(ubsNome(p.ubs))+' até '+br(p.retorno))+'</b><div class="note" style="color:#3e5a4c">Leve esta guia e seus remédios.</div></div>'+
   (meds(p).length?'<div class="sec2 blk"><h4>Seus remédios e horários</h4>'+medsHTML(p,true)+'</div>':'')+
   (p.orient&&p.orient.length?'<div class="sec2 blk"><h4>Cuidados em casa</h4>'+li(p.orient)+'</div>':'')+
   (p.alerta&&p.alerta.length?'<div class="sec2 blk warn"><h4>Procure atendimento se</h4>'+li(p.alerta)+'</div>':'')+
   (has(p.pend)?'<div class="sec2 blk"><h4>Exames que ainda vão sair</h4>'+li(p.pend)+'<div class="note">A UBS acompanha o resultado. Pergunte na consulta.</div></div>':'')+
   '<div class="sec2 blk"><h4>Por que você foi internado</h4>'+esc(p.diag||p.resumo||'—')+'</div>'+contHTML(p,true);
 }
 dlg.innerHTML='<button class="x" type="button" data-close aria-label="Fechar">×</button><h3 id="dlg-h" class="sr-only">Plano de alta no celular do paciente</h3><p class="note" style="margin:0 0 10px">Como o paciente vê ao ler o QR</p><div class="phone">'+top+'<div class="phone-body">'+body+'</div></div>'+
  '<div class="acts" style="margin-top:14px"><button class="btn sec sm" type="button" data-send="'+p.id+'">Voltar ao envio</button></div>';
 showDlg();
 const b=document.getElementById('p-ok');
 if(b){const go=()=>{const err=document.getElementById('p-err');const w=bloqueio();if(w){err.textContent='Muitas tentativas erradas. Tente de novo em '+w+' min.';return}
   const d=document.getElementById('p-cpf').value.replace(/\D/g,'');
   if(!p.cpf||d!==String(p.cpf).replace(/\D/g,'')){falhou();err.textContent='CPF não confere com o plano.';return}
   log(p,'Paciente','Abriu o plano no celular (CPF confirmado)','a');save();openPatient(p,true)};
  b.onclick=go;document.getElementById('p-cpf').onkeydown=e=>{if(e.key==='Enter')go()};document.getElementById('p-cpf').focus()}
}
if(dlg){
 dlg.addEventListener('click',e=>{
  if(e.target===dlg||e.target.closest('[data-close]')){dlg.close();return}
  const c=e.target.closest('[data-ch]');if(c){dlgCh=c.dataset.ch;openSend(byId(Number(dlg.dataset.id)))}
 });
 dlg.addEventListener('close',()=>{if(dlg.open)return;dlg.innerHTML='';if(ti<0&&(view==='hospital'||view==='retorno'))render()});
}
document.addEventListener('click',e=>{
 const s=e.target.closest('[data-send]');if(s){openSend(byId(Number(s.dataset.send)));return}
 const pt=e.target.closest('[data-patient]');if(pt)openPatient(byId(Number(pt.dataset.patient)),false);
});

// Demonstração para o pitch: cada passo faz a ação sozinho e destaca o que mostrar.
// Avance com Próximo, seta para a direita ou o passador de slides (Page Down).
const G=()=>byId(S.guia);
const logOnce=(p,q,a,k)=>{if(p&&!p.log.some(l=>l.a===a))log(p,q,a,k)};
const pickFrancisco=()=>{const sel=document.getElementById('f-int');if(sel&&!sel.value){sel.value='0';sel.dispatchEvent(new Event('change'))}};
const TOUR=[
 {v:'hospital',t:['#route'],h:'Este é o Sr. Francisco',p:'70 anos, mora sozinho em Londrina. Sai de 15 dias internado com 3 remédios, curativo diário e retorno na UBS. Hoje a UBS não sabe o que o hospital fez.'},
 {v:'hospital',act:pickFrancisco,t:[()=>document.getElementById('f-int')?.closest('.card')],h:'1. O hospital prepara a alta',p:'O prontuário se preenche sozinho. Primeiro aparece só o que a UBS precisa: remédios com horário, cuidados, alertas, exames pendentes e retorno.'},
 {v:'hospital',act:()=>{if(!G()){pickFrancisco();document.getElementById('gerar')?.click()}},t:['.guia'],h:'Um clique gera o plano e o QR',p:'A UBS é avisada na hora. O QR não carrega dados de saúde.'},
 {v:'hospital',dlg:1,act:()=>{const g=G();dlgCh='whats';openSend(g);logOnce(g,'Dr. Paulo Nunes (hospital)','Confirmou o envio do plano ao paciente por WhatsApp','h')},t:['#s-go'],h:'O plano chega ao paciente',p:'O WhatsApp abre com a mensagem pronta, sem dados clínicos. O profissional envia e confirma.'},
 {v:'hospital',dlg:1,act:()=>{const g=G();logOnce(g,'Paciente','Abriu o plano no celular (CPF confirmado)','a');openPatient(g,true)},t:['.phone'],h:'O paciente sabe o próximo passo',p:'Depois de confirmar o CPF, Francisco vê a consulta marcada, os horários dos remédios e quando procurar ajuda.'},
 {v:'ubs',prep:()=>{const g=G();S.user={ubs:g.ubs,nome:'Enf. Ana Ribeiro'};S.sel.ubs=g.id;S.sel.exc=null;S.sel.ok=null;logOnce(g,'Enf. Ana Ribeiro ('+g.ubs+')','Abriu o plano pelo QR Code','a')},t:[()=>document.querySelector('.cols>div:last-child>.card')],h:'2. A UBS lê o QR',p:'Na UBS Interlagos o plano abre completo. Ninguém repete exame nem pergunta tudo de novo.'},
 {v:'ubs',prep:()=>{const g=G();if(g.status==='enviado'){g.status='recebido';g.recebido=day(0);log(g,'Enf. Ana Ribeiro ('+g.ubs+')','Confirmou recebimento','o')}if(!g.atend){g.status='atendido';g.atend={data:day(0),prof:'Enf. Ana Ribeiro',conduta:'Curativo avaliado: lesão limpa, em cicatrização. Remédios conciliados com a farmácia. Consulta médica usando os exames do hospital, sem repetir. Visita do ACS agendada.',prox:day(30)};log(g,'Enf. Ana Ribeiro ('+g.ubs+')','Registrou atendimento','o')}},t:['.ubsbox'],h:'A UBS confirma e registra o atendimento',p:'O hospital vê que o plano chegou. Enfermagem, farmácia, médico e ACS usam a mesma informação, sem telefonema nem papel.'},
 {v:'gestor',t:['.kpis'],h:'3. O gestor vê a rede',p:'Cada taxa mostra período, conta e definição: quem já devia ter voltado, quantos foram atendidos e quantos atrasaram.'},
 {v:'gestor',t:['.busca-g','.kpis'],h:'Busca ativa',p:'Cada atrasado aparece com o que já foi tentado, o próximo passo e o responsável.'},
 {v:'ubs',prep:()=>{const j=byId(2);S.user={ubs:j.ubs,nome:'ACS Rosa Lima'};S.sel.ubs=j.id;S.sel.exc=null;S.sel.ok=null;if(!(j.busca||[]).some(b=>b.res==='reag'))addBusca(j,{data:day(0),prof:'ACS Rosa Lima',canal:CANAIS[2],res:'reag',agend:day(2),obs:'Paciente sem crédito no celular. Curativo será feito na UBS.'},'ACS Rosa Lima ('+j.ubs+')')},t:['.busca'],h:'A UBS fecha o ciclo',p:'João não atendeu o telefone. Na visita domiciliar, a ACS reagendou a consulta e o prazo voltou a contar.'},
 {v:'retorno',prep:()=>{S.sel.retorno=G().id},t:['.ubsbox'],h:'4. O paciente voltou ao hospital',p:'O pronto-socorro vê na hora o que a UBS fez depois da alta.'},
 {v:'retorno',t:['.tl'],h:'Alta do hospital não é alta do SUS',p:'Todo o caminho do Francisco numa só linha do tempo. A informação acompanha o paciente, onde quer que ele seja atendido.'}
];
let ti=-1;
// Modo automático: a demonstração inteira dura 2 minutos. O tempo é dividido entre os
// passos pelo tamanho do texto (o último passo também conta, para a fala final).
let auto=true,ttimer=null,tourTxt=false;
const DEMO_MS=120000;
const peso=s=>Math.max(90,s.h.length+s.p.length);
const PESOS=TOUR.reduce((a,s)=>a+peso(s),0);
const stepMs=s=>Math.round(peso(s)/PESOS*DEMO_MS);
const mmss=ms=>{const t=Math.max(0,Math.round(ms/1000));return Math.floor(t/60)+':'+pad(t%60)};
const restante=(i,gasto)=>TOUR.slice(i).reduce((a,s)=>a+stepMs(s),0)-gasto;
function tourLabel(gasto){if(ti<0)return;const r=mmss(restante(ti,gasto||0));const n=document.getElementById('t-n');if(n)n.textContent='Demonstração · '+(ti+1)+' de '+TOUR.length+' · '+r+' restantes';const st=document.getElementById('tourstat');if(st)st.textContent=(auto?'':'Pausada · ')+(ti+1)+' de '+TOUR.length+' · '+r}
function tourBar(on){document.getElementById('tourbtn').hidden=on;const db=document.getElementById('demobar');if(db)db.hidden=!on;document.body.classList.toggle('demo-on',on);['tourstat','tourtxt','tourstop','tournext'].forEach(id=>{const b=document.getElementById(id);if(b)b.hidden=!on});const t=document.getElementById('tourtxt');if(t){t.textContent=tourTxt?'Ocultar roteiro':'Mostrar roteiro';t.setAttribute('aria-pressed',String(tourTxt))}}
function setTxt(on){tourTxt=on;if(ti>=0)tbox.hidden=!on;tourBar(ti>=0)}
function setAuto(on){auto=on;tourLabel(0);const b=document.getElementById('t-play');if(b){b.textContent=on?'Pausar':'Continuar';b.setAttribute('aria-pressed',String(on))}tourTimer()}
function tourTimer(){clearTimeout(ttimer);clearInterval(tourTimer.iv);const tk=document.getElementById('t-tick');const on=ti>=0&&auto;if(tk){tk.style.width='0%';tk.parentElement.hidden=!on}if(!on)return;const ms=stepMs(TOUR[ti]),t0=Date.now();if(tk)tourTimer.iv=setInterval(()=>{tk.style.width=Math.min(100,(Date.now()-t0)/ms*100)+'%';tourLabel(Date.now()-t0)},250);ttimer=setTimeout(()=>{clearInterval(tourTimer.iv);tourLabel(ms);if(ti>=0&&auto&&ti<TOUR.length-1)tourGo(ti+1)},ms)}
const tbox=document.getElementById('tour');
function fresh(){S={pac:seed(),user:null,used:[],sel:{},guia:null,filtro:'todos'};save()}
function tourMark(){
 document.querySelectorAll('.tour-hi').forEach(e=>e.classList.remove('tour-hi'));
 if(ti<0||!tbox)return null;
 const s=TOUR[ti];if(view!==s.v)return null;
 for(const q of s.t){const el=typeof q==='function'?q():document.querySelector(q);if(el){el.classList.add('tour-hi');return el}}
 return null;
}
function stepRun(s){
 if(dlg.open&&!s.dlg)dlg.close();
 if(s.prep){s.prep();save()}
 autoSess(s.v);
 if(view!==s.v){view=s.v;history.replaceState(null,'','#'+view)}
 render();
 if(s.act){s.act();save()}
}
function tourGo(i){
 i=Math.max(0,Math.min(TOUR.length-1,i));
 // Voltar refaz o roteiro do início até o passo pedido, para a tela ficar coerente
 if(i<ti){ti=0;if(dlg.open)dlg.close();fresh();for(let j=0;j<i;j++){ti=j;stepRun(TOUR[j])}}
 ti=i;const s=TOUR[ti];
 tbox.hidden=!tourTxt;tourBar(true);
 tourLabel(0);
 document.getElementById('t-h').textContent=s.h;
 document.getElementById('t-p').textContent=s.p;
 document.getElementById('t-bar').style.width=((ti+1)/TOUR.length*100)+'%';
 document.getElementById('t-prev').disabled=ti===0;
 document.getElementById('t-next').textContent=ti===TOUR.length-1?'Concluir':'Próximo';document.getElementById('tournext').textContent=ti===TOUR.length-1?'Concluir':'Próximo';
 stepRun(s);window.scrollTo({top:0});
 const el=tourMark();
 if(el&&!s.dlg){const r=el.getBoundingClientRect();if(r.top<80||r.bottom>innerHeight-220)el.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}
 document.getElementById('t-next').focus({preventScroll:true});
 tourTimer();
}
function tourEnd(){clearTimeout(ttimer);clearInterval(tourTimer.iv);ti=-1;tbox.hidden=true;tourBar(false);if(dlg.open)dlg.close();tourMark();document.getElementById('tourbtn')?.focus()}
function startDemo(){if(ti>=0)tourEnd();fresh();view='hospital';setAuto(true);tourGo(0)}
if(tbox){
 document.getElementById('tourbtn').onclick=startDemo;
 document.getElementById('t-next').onclick=()=>ti>=TOUR.length-1?tourEnd():tourGo(ti+1);
 document.getElementById('t-prev').onclick=()=>tourGo(ti-1);
 document.getElementById('t-x').onclick=()=>setTxt(false);
 document.getElementById('tourtxt').onclick=()=>setTxt(!tourTxt);
 document.getElementById('tourstop').onclick=tourEnd;
 document.getElementById('tournext').onclick=()=>document.getElementById('t-next').click();
 document.getElementById('t-play').onclick=()=>setAuto(!auto);
 document.addEventListener('keydown',e=>{if(ti<0)return;if(e.key==='Escape'){tourEnd();return}
  if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;
  if(e.key===' '||e.key==='k'){e.preventDefault();setAuto(!auto);return}
  if(e.key==='r'||e.key==='R'){e.preventDefault();setTxt(!tourTxt);return}
  if(e.key==='ArrowRight'||e.key==='PageDown'){e.preventDefault();document.getElementById('t-next').click()}
  else if((e.key==='ArrowLeft'||e.key==='PageUp')&&ti>0){e.preventDefault();tourGo(ti-1)}});
 // Barra de espaço pausa/continua sem acionar o botão em foco
 document.addEventListener('keyup',e=>{if(ti>=0&&e.key===' '&&!/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))e.preventDefault()});
 if(location.hash==='#demo')setTimeout(startDemo,0);
}
render();
}
