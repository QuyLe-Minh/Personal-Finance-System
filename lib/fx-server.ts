import {database,read,saveApiRate} from './db';
import {createFxRefresher,scheduleFxRefresh} from './fx';

// Next's route and instrumentation bundles share one refresh queue and timer.
const shared=globalThis as typeof globalThis & {
 financeFx?:{refresh:ReturnType<typeof createFxRefresher>;stop?:()=>void};
};
function service(){
 return shared.financeFx??= {refresh:createFxRefresher(()=>read(database()),rate=>{saveApiRate(database(),rate);})};
}
export const updateFx=(force=false)=>service().refresh(force);
export function startFxScheduler(){const state=service();state.stop??=scheduleFxRefresh(()=>state.refresh());}
