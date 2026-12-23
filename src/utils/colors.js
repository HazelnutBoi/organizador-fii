// Paleta extendida de 50 colores pastel vibrantes pero legibles
import { normalizeCode } from './constants';

const PASTEL_PALETTE = [
  '#FFEBEE', '#FFCDD2', '#FCE4EC', '#F8BBD0', '#F3E5F5', '#E1BEE7',
  '#EDE7F6', '#D1C4E9', '#E8EAF6', '#C5CAE9', '#E3F2FD', '#BBDEFB',
  '#E1F5FE', '#B3E5FC', '#E0F7FA', '#B2EBF2', '#E0F2F1', '#B2DFDB',
  '#E8F5E9', '#C8E6C9', '#F1F8E9', '#DCEDC8', '#F9FBE7', '#F0F4C3',
  '#FFFDE7', '#FFF9C4', '#FFF8E1', '#FFECB3', '#FFF3E0', '#FFE0B2',
  '#FBE9E7', '#FFCCBC', '#EFEBE9', '#D7CCC8', '#ECEFF1', '#CFD8DC',
  '#FFE5EC', '#E2F0CB', '#E0ECFF', '#FDE2E4', '#D8F3DC', '#EDE0D4',
  '#E6E6FA', '#D6EAF8', '#D1F2EB', '#FCF3CF', '#FAE5D3', '#EBDEF0',
];

export const getMateriaColor = (codigo) => {
  const clean = normalizeCode(codigo);
  if (!clean) return '#FFFFFF';

  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = clean.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % PASTEL_PALETTE.length;
  return PASTEL_PALETTE[index];
};