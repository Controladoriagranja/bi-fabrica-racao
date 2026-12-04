/* Navegação nativa sincronizada com dataZoom; não altera dados ou séries. */
window.ChartNativeScroll=(()=>{
 const states=new WeakMap();
 const style=document.createElement('style');
 style.textContent='.chart-native-scroll{position:absolute;left:20px;right:20px;bottom:8px;height:18px;overflow-x:scroll;overflow-y:hidden;z-index:5;overscroll-behavior-x:contain;scroll-behavior:auto;color-scheme:light}.chart-native-scroll>div{height:1px;pointer-events:none}html[data-theme=dark] .chart-native-scroll{color-scheme:dark}.chart-native-scroll:focus-visible{outline:2px solid var(--primary);outline-offset:2px}';document.head.append(style);
 function attach(chart){
  let state=states.get(chart);
  if(!state){
   const host=chart.getDom();if(getComputedStyle(host).position==='static')host.style.position='relative';
   const bar=document.createElement('div'),spacer=document.createElement('div');bar.className='chart-native-scroll';bar.tabIndex=0;bar.setAttribute('role','region');bar.setAttribute('aria-label','Rolagem horizontal do gráfico');bar.title='Arraste para navegar pelos períodos.';bar.append(spacer);host.append(bar);
   state={bar,spacer,start:0,span:100,index:0,locked:false};states.set(chart,state);
   bar.addEventListener('scroll',()=>{if(state.locked)return;const max=bar.scrollWidth-bar.clientWidth;if(max<=0)return;const start=Math.max(0,Math.min(100-state.span,bar.scrollLeft/max*(100-state.span)));if(Math.abs(start-state.start)<.02)return;state.start=start;chart.dispatchAction({type:'dataZoom',dataZoomIndex:state.index,start,end:start+state.span});},{passive:true});
   chart.on('datazoom',()=>sync(chart));
   const resize=chart.resize.bind(chart);chart.resize=(...args)=>{const result=resize(...args);sync(chart);return result;};
   const clear=chart.clear.bind(chart);chart.clear=(...args)=>{bar.hidden=true;return clear(...args);};
   const dispose=chart.dispose.bind(chart);chart.dispose=(...args)=>{state.observer?.disconnect();bar.remove();states.delete(chart);return dispose(...args);};
   if(window.ResizeObserver){state.observer=new ResizeObserver(()=>sync(chart));state.observer.observe(host);}
  }
  sync(chart);
 }
 function sync(chart){
  const s=states.get(chart);if(!s||chart.isDisposed?.())return;
  const option=chart.getOption(),zoom=option.dataZoom||[],index=zoom.findIndex(z=>z.type==='slider'&&z.orient!=='vertical');
  if(index<0){s.bar.hidden=true;return;}const z=zoom[index];s.index=index;
  let start=z.start??0,end=z.end??100;const count=option.xAxis?.[0]?.data?.length;
  if(count>1&&Number.isFinite(z.startValue)&&Number.isFinite(z.endValue)){start=z.startValue/(count-1)*100;end=z.endValue/(count-1)*100;}
  s.start=Math.max(0,Math.min(100,start));s.span=Math.max(.01,Math.min(100,end-start));s.bar.hidden=false;
  s.locked=true;s.spacer.style.width=(s.bar.clientWidth*100/s.span)+'px';const max=s.bar.scrollWidth-s.bar.clientWidth;
  s.bar.scrollLeft=s.span>=100?0:max*s.start/(100-s.span);s.locked=false;
 }
 return Object.freeze({attach});
})();
