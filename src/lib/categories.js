export const INCOME_COLOR = '#1F7A5C';
export const DEFAULT_CATEGORIES = [
  { id: 'food', type: 'expense', label: 'อาหาร', icon: '🍜', color: '#C97B3D' },
  { id: 'transport', type: 'expense', label: 'เดินทาง', icon: '🚗', color: '#3D7EA6' },
  { id: 'housing', type: 'expense', label: 'ที่พัก/บ้าน', icon: '🏠', color: '#57519C' },
  { id: 'shopping', type: 'expense', label: 'ช้อปปิ้ง', icon: '🛍️', color: '#B0568C' },
  { id: 'entertainment', type: 'expense', label: 'บันเทิง', icon: '🎮', color: '#6B5CA5' },
  { id: 'health', type: 'expense', label: 'สุขภาพ', icon: '💊', color: '#4E9E7E' },
  { id: 'education', type: 'expense', label: 'การศึกษา', icon: '📚', color: '#2E6B7E' },
  { id: 'bills', type: 'expense', label: 'บิล/ค่าน้ำค่าไฟ', icon: '🧾', color: '#A66B3D' },
  { id: 'other_expense', type: 'expense', label: 'อื่นๆ', icon: '📦', color: '#8A8275' },
  { id: 'salary', type: 'income', label: 'เงินเดือน', icon: '💰', color: INCOME_COLOR },
  { id: 'freelance', type: 'income', label: 'รายได้เสริม', icon: '💻', color: INCOME_COLOR },
  { id: 'gift', type: 'income', label: 'ของขวัญ/โบนัส', icon: '🎁', color: INCOME_COLOR },
  { id: 'other_income', type: 'income', label: 'อื่นๆ', icon: '📥', color: INCOME_COLOR },
];
export const COLOR_PALETTE = ['#C97B3D', '#3D7EA6', '#57519C', '#B0568C', '#6B5CA5', '#4E9E7E', '#2E6B7E', '#A66B3D', '#8A8275', '#B8433D', '#5B8C3A', '#D1A32E'];
export const isCustomCategory = (id) => typeof id === 'string' && id.startsWith('c-');
export const newCategoryId = () => 'c-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
export const buildCatMap = (cats) => Object.fromEntries(cats.map((c) => [c.id, c]));
