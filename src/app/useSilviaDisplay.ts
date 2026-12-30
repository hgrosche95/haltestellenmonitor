import { useEffect, useState } from "react";
import type { HaEntity } from "./homeassistant";

// Fully Kiosk only receives the five display values. It cannot issue commands.
export function useSilviaDisplay(enabled: boolean) {
  const [values,setValues] = useState<Record<string,HaEntity>>();
  useEffect(()=>{
    if(!enabled || window.HaBridge) return;
    let active=true, busy=false, next=0;
    const tick=async()=>{
      if(document.hidden || busy || Date.now()<next) return;
      busy=true;
      const started=Date.now();
      const controller=new AbortController();
      const timeout=setTimeout(()=>controller.abort(),7000);
      let delay=15000;
      try {
        const res=await fetch("/api/silvia",{cache:"no-store",signal:controller.signal});
        const item=res.ok ? await res.json() : null;
        if(!active)return;
        if(!item || Math.abs(Date.now()-item.stamp)>60000) setValues(undefined);
        else {
          const value=(v:unknown)=>({s:String(v),a:{}});
          setValues({
            "switch.kuche_kaffeemaschine_silvia":value(item.state),
            "sensor.kuche_kaffeemaschine_silvia_leistung":value(item.watts),
            "sensor.silvia_einschaltzeit":value(item.since),
            "sensor.silvia_heizzyklus":value(item.cycle),
            "sensor.silvia_verlauf":value(item.log),
          });
          if(item.state==="on")delay=1000;
        }
      }catch{if(active)setValues(undefined);delay=5000;}
      finally{clearTimeout(timeout);busy=false;next=started+delay-50;}
    };
    const resume=()=>{next=0;void tick();};
    resume();
    const id=setInterval(tick,250);
    document.addEventListener("visibilitychange",resume);
    return ()=>{active=false;clearInterval(id);document.removeEventListener("visibilitychange",resume);};
  },[enabled]);
  return enabled?values:undefined;
}
