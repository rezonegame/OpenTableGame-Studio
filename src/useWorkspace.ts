import { computed, ref, type Ref } from "vue";
import { localStorage } from "./storage";
import { viewFor, visibleTools } from "./catalog";
import { preferences, readPreferences, presets, type Prefs } from "./workspace";
import type { Draft } from "./model";

const defaultsKey = "otgs.space";
const recentKey = "otgs.recent";
const key = (id:string) => "otgs.view." + id;

// Navigation and panel preferences never become game data or undo entries.
export function useWorkspace(doc:Ref<Draft | undefined>, report:(e:unknown)=>void) {
  const read = (name:string) => {
    try { return localStorage.getItem(name); } catch { return null; }
  };
  const write = (name:string, value:string) => {
    try { localStorage.setItem(name,value); return true; }
    catch (error) { report("工作空间设置仅在本次打开时有效 · " + String(error)); return false; }
  };
  const original = read(defaultsKey);
  const valid = readPreferences(original);
  const damagedSpace = ref(original !== null && !valid);
  const defaults = ref(valid ?? preferences(null));
  const useDefault = ref(!!valid && read("otgs.taskSpaces") !== "auto");
  const recentId = ref(read(recentKey));
  const minimal = ref(false);
  const active = ref([...defaults.value.active]);
  const prefs = computed(() => ({
    ...defaults.value, active:doc.value ? active.value : defaults.value.active,
  }));
  const rail = computed(() => doc.value ? visibleTools(active.value,doc.value.tool) : []);
  const spaceName = computed(()=>[...presets,...prefs.value.saved]
    .find(p=>p.ids.join()===prefs.value.active.join())?.name ?? "自定义");
  function rememberView(){
    if(!doc.value)return;
    write(key(doc.value.id),JSON.stringify({active:active.value,minimal:minimal.value}));
  }
  function enter(d:Draft){
    const raw=read(key(d.id));
    const view=viewFor(d.tool,raw,!raw && useDefault.value ? defaults.value.active : undefined);
    active.value=view.active;
    minimal.value=view.minimal;
    recentId.value=d.id;
    write(recentKey,d.id);
    if(!raw)rememberView();
  }
  function applySpace(next:Prefs, automatic=false){
    if(damagedSpace.value && original!==null){
      if(!write("otgs.space.unreadable",original))return;
      damagedSpace.value=false;
    }
    if(doc.value){
      active.value=[...next.active];
      rememberView();
      // Pinning tools in one document must not change the default for new games.
      defaults.value={...next,active:defaults.value.active};
    }else{
      defaults.value=next;
      useDefault.value=!automatic;
    }
    write("otgs.taskSpaces",useDefault.value?"fixed":"auto");
    write(defaultsKey,JSON.stringify(defaults.value));
  }
  function pinCurrent(){
    if(!doc.value || active.value.includes(doc.value.tool))return;
    active.value=[...active.value,doc.value.tool];
    rememberView();
  }
  function setMinimal(value:boolean){
    minimal.value=value;
    rememberView();
  }
  return { prefs, rail, spaceName, minimal, recentId, damagedSpace, useDefault,
    applySpace, enter, pinCurrent, setMinimal };
}
