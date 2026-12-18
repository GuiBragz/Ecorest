export type Category = 'Hortifruti' | 'Grãos' | 'Carnes' | 'Laticínios' | 'Outros';
export type Unit = 'kg' | 'un' | 'L';
export type Reason = 'Produção em excesso' | 'Vencimento' | 'Armazenamento inadequado' | 'Problemas no preparo' | 'Sobras não aproveitadas' | 'Outros';

export const CATEGORIES: Category[] = ['Hortifruti', 'Grãos', 'Carnes', 'Laticínios', 'Outros'];
export const REASONS: Reason[] = ['Produção em excesso', 'Vencimento', 'Armazenamento inadequado', 'Problemas no preparo', 'Sobras não aproveitadas', 'Outros'];
export const UNITS: Unit[] = ['kg', 'un', 'L'];

export interface Product {
  id: string;
  name: string;
  category: Category;
  unit: Unit;
  quantity: number;
  minQuantity: number;
  unitCost: number;
  expiration: string;
}
export interface Waste {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  unit: Unit;
  unitCost: number;
  reason: Reason;
  createdAt: string;
}
export interface Movement {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  unit: Unit;
  kind: 'entrada' | 'consumo';
  createdAt: string;
}
// Contrato de dados compartilhado entre as telas Android e as respostas da API.
// O servidor é a fonte de verdade para quantidades, custos e movimentações.
export interface Database {
  products: Product[];
  wastes: Waste[];
  movements: Movement[];
  demo: boolean;
}

// Identificador auxiliar para dados locais/demonstração; não substitui IDs
// criptograficamente seguros em operações de autenticação.
export const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
export const money = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const amount = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
export const numberFromInput = (v: string) => Number(v.trim().replace(',', '.'));
export const toInput = (v: number) => String(v).replace('.', ',');
export const dayString = (offset: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const year = d.getFullYear();
  return `${year}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
// Interpreta datas de validade em formato YYYY-MM-DD usando meio-dia local,
// reduzindo ambiguidades de fuso na comparação por dias corridos.
export const daysUntil = (date: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const d = new Date(`${date}T12:00:00`);
  if (Number.isNaN(d.getTime()) || d.getFullYear() !== Number(date.slice(0, 4)) ||
      d.getMonth() + 1 !== Number(date.slice(5, 7)) || d.getDate() !== Number(date.slice(8, 10))) return null;
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  return Math.round((d.getTime() - today.getTime()) / 86400000);
};
export const formatDate = (date: string) => {
  if (!date) return 'Sem validade';
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
};
export const productEmoji = (name: string, category: Category) => {
  const n = name.toLowerCase();
  if (n.includes('tomate')) return '🍅';
  if (n.includes('arroz')) return '🍚';
  if (n.includes('alface')) return '🥬';
  if (n.includes('leite')) return '🥛';
  if (n.includes('frango')) return '🍗';
  if (n.includes('azeite')) return '🫒';
  if (category === 'Hortifruti') return '🥦';
  if (category === 'Carnes') return '🥩';
  if (category === 'Laticínios') return '🧀';
  if (category === 'Grãos') return '🌾';
  return '📦';
};

// Conjunto de dados fictícios destinado exclusivamente à demonstração da interface.
export const demoDatabase = (): Database => ({
  demo: true,
  products: [
    { id: 'tomate', name: 'Tomate', category: 'Hortifruti', unit: 'kg', quantity: 8, minQuantity: 3, unitCost: 12, expiration: dayString(2) },
    { id: 'arroz', name: 'Arroz', category: 'Grãos', unit: 'kg', quantity: 18, minQuantity: 5, unitCost: 6.5, expiration: dayString(150) },
    { id: 'frango', name: 'Frango', category: 'Carnes', unit: 'kg', quantity: 6, minQuantity: 4, unitCost: 24.5, expiration: dayString(4) },
    { id: 'alface', name: 'Alface', category: 'Hortifruti', unit: 'un', quantity: 12, minQuantity: 5, unitCost: 3, expiration: dayString(1) },
    { id: 'azeite', name: 'Azeite', category: 'Outros', unit: 'L', quantity: 1, minQuantity: 2, unitCost: 38, expiration: dayString(200) },
    { id: 'leite', name: 'Leite', category: 'Laticínios', unit: 'L', quantity: 7, minQuantity: 3, unitCost: 5.9, expiration: dayString(6) },
  ],
  wastes: [
    { id: 'w1', productId: 'tomate', productName: 'Tomate', quantity: 1.5, unit: 'kg', unitCost: 12, reason: 'Vencimento', createdAt: new Date(Date.now() - 86400000).toISOString() },
    { id: 'w2', productId: 'arroz', productName: 'Arroz', quantity: 2, unit: 'kg', unitCost: 6.5, reason: 'Produção em excesso', createdAt: new Date(Date.now() - 2 * 86400000).toISOString() },
    { id: 'w3', productId: 'frango', productName: 'Frango', quantity: 1, unit: 'kg', unitCost: 24.5, reason: 'Problemas no preparo', createdAt: new Date(Date.now() - 4 * 86400000).toISOString() },
    { id: 'w4', productId: 'alface', productName: 'Alface', quantity: 2, unit: 'un', unitCost: 3, reason: 'Armazenamento inadequado', createdAt: new Date(Date.now() - 5 * 86400000).toISOString() },
  ],
  movements: [],
});

export const emptyDatabase = (): Database => ({ products: [], wastes: [], movements: [], demo: false });
