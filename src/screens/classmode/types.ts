import type { SkillScore } from '../../analysis/engine';
import type { ClassModeState, GroupSet, Student } from '../../db/types';
import type { Timer } from './state';
import type { Picker } from './usePicker';

export type Tool = 'picker' | 'timer' | 'groups' | 'seating' | 'score' | 'games';

/** Everything a Class Mode tool needs (passed down from the Class Mode screen). */
export interface ToolProps {
  classId: number;
  students: Student[];
  absent: number[];
  skipAbsent: boolean;
  projector: boolean;
  state: ClassModeState;
  update: (patch: Partial<ClassModeState>) => Promise<void>;
  timer: Timer;
  picker: Picker;
  byStudent?: Map<number, SkillScore[]>;
  groupSets: GroupSet[];
  nameOf: (id: number) => string;
}
