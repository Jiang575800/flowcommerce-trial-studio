// Extension point for a future mastering pass. The current clip assembler
// does not consume a mix, burn captions or generate audio.
import type {Cue} from './schemas.ts'
type Track={asset_id:string;revision:string;start_ms:number;gain_db:number;end_ms?:number}
export type Finishing={
  captions?:{cues:Cue[];style?:{font:string;size:number;color:string;position:'top'|'bottom'}}
  music?:Track
  effects?:Track[]
}
export type MasteringPass=(picture:string,settings:Finishing,output:string)=>Promise<void>
