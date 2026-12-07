const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx={};ctx.window=ctx;vm.createContext(ctx);
for(const file of ['gastos-mensal','gastos-drilldown'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/js',file+'.js'),'utf8'),ctx);
const D=ctx.ExpenseDrilldown;
const source={empresa_codigo:'1',planta_codigo:'3',ano:2026,mes:10,conta:'CONSUMO OPERACIONAL',conta_codigo:'19',analitico:'Energia Eletrica',analitico_codigo:'70'};
const rows=[{...source,centro_custo_codigo:'224',valor:'100.10'},{...source,centro_custo_codigo:'225',valor:'49.90'},
 {...source,unidade_codigo:'52',centro_custo_codigo:'225',valor:30},
 {...source,conta:'MATERIAIS DIRETOS',conta_codigo:'13',analitico:'Lenha',valor:320},
 {...source,mes:11,valor:50}];
const checks=[{...source,producao_kg:1000},{...source,mes:11,producao_kg:2000}];
const model=D.build(rows,checks);
assert.equal(model.total.total,55000);assert.equal(model.kg,3000);
assert.equal(model.accounts.size,2);
assert.equal(model.accounts.get('CONSUMO OPERACIONAL').total,23000);
assert.equal(model.accounts.get('CONSUMO OPERACIONAL').analytics.size,1);
for(const account of model.accounts.values()){
 assert.equal(D.totals([...account.analytics.values()],model.periods).total,account.total);
 for(const period of model.periods)assert.equal(D.totals([...account.analytics.values()],model.periods).values[period],account.values[period]??null);
}
assert.equal([...model.accounts.values()].reduce((sum,row)=>sum+row.total,0),model.total.total);
assert.ok(Math.abs([...model.accounts.values()].reduce((sum,row)=>sum+D.metrics(row,model.total.total,model.kg).percentage,0)-100)<1e-10);
assert.equal(D.metrics(model.total,model.total.total,model.kg).cost,550/3000);
const account=model.accounts.get('CONSUMO OPERACIONAL'),analytic=[...account.analytics.values()][0];
assert.equal(D.metrics(analytic,model.total.total,model.kg).percentage,230/550*100);
assert.equal(D.matches(account,'224'),true);assert.equal(D.matches(account,'energia'),true);
assert.equal(D.build(rows,[...checks,checks[0]]).kg,3000);
assert.equal(D.build(rows,[{...source,producao_kg:null}]).kg,null);
assert.equal(D.build(rows,[{...source,producao_kg:0}]).kg,null);
assert.equal(D.metrics(account,0,null).percentage,null);assert.equal(D.metrics(account,55000,null).cost,null);
assert.equal(D.build([],checks).total.total,null);
assert.equal(model.accounts.get('MATERIAIS DIRETOS').values['2026-11'],undefined);
assert.equal(D.build([{...source,valor:1},{...source,mes:11,conta:'OUTRA DESCRIÇÃO',valor:2}],checks).accounts.size,2);
// Reference amounts from the request; test fixture only, never embedded in the UI.
const reference=D.build([{...source,valor:1113185.13}],[{...source,producao_kg:24254506}]);
assert.equal(D.metrics(reference.total,reference.total.total,reference.kg).cost.toFixed(4),'0.0459');
assert.equal(D.metrics(reference.total,reference.total.total,reference.kg).cost.toFixed(2),'0.05');
console.log('PASS: account/analytic sums, monthly totals, 100%, full-period denominator, kg base, missing values and reference R$/kg.');
