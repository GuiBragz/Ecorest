import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as Print from 'expo-print';
import type { Database, Waste } from './data';
import { money, amount } from './data';

// Protege a montagem do relatório HTML contra interpretação de conteúdo do usuário.
const escapeHtml = (x: unknown) => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
// Escapa separadores, aspas e valores que poderiam disparar fórmulas em planilhas.
const csvCell = (value: unknown) => {
  let v = String(value ?? '');
  if (/^\s*[=+@\-\t\r]/.test(v)) v = "'" + v;
  return `"${v.replace(/"/g, '""')}"`;
};
const csv = (rows: unknown[][]) => '\ufeff' + rows.map(row => row.map(csvCell).join(';')).join('\r\n');
const shareFile = async (file: File, mimeType: string) => {
  if (!await Sharing.isAvailableAsync()) throw new Error('Compartilhamento indisponível neste dispositivo.');
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: 'Compartilhar relatório EcoRest' });
};
export const shareStockCsv = async (db: Database) => {
  const rows: unknown[][] = [['Alimento','Categoria','Unidade','Quantidade','Estoque mínimo','Custo unitário (R$)','Valor total (R$)','Validade']];
  db.products.forEach(p => rows.push([p.name,p.category,p.unit,p.quantity,p.minQuantity,p.unitCost,Math.round(p.quantity*p.unitCost*100)/100,p.expiration]));
  const file = new File(Paths.cache, 'ecorest-estoque.csv');
  await file.write(csv(rows));
  await shareFile(file, 'text/csv');
};
export const shareLossCsv = async (wastes: Waste[]) => {
  const rows: unknown[][] = [['Data','Alimento','Quantidade','Unidade','Custo unitário (R$)','Custo perda (R$)','Motivo']];
  wastes.forEach(w => rows.push([w.createdAt,w.productName,w.quantity,w.unit,w.unitCost,Math.round(w.quantity*w.unitCost*100)/100,w.reason]));
  const file = new File(Paths.cache, 'ecorest-desperdicios.csv');
  await file.write(csv(rows));
  await shareFile(file, 'text/csv');
};
// O relatório PDF é gerado no dispositivo; a seleção dos registros já deve
// respeitar a conta autenticada e o período escolhido pelo usuário.
export const shareLossPdf = async (wastes: Waste[], establishment: string, days: number) => {
  const cost = wastes.reduce((total,w)=>total + w.quantity*w.unitCost,0);
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>body{font:12px Arial,sans-serif;color:#21372c;margin:26px}h1{color:#087447}table{border-collapse:collapse;width:100%;font-size:10px}th,td{border-bottom:1px solid #ddd;text-align:left;padding:8px 5px}th{background:#e7f3e9}.summary{padding:12px;background:#f2f8f2;margin-bottom:20px}</style></head><body><h1>EcoRest | Relatório de desperdício</h1><p>${escapeHtml(establishment || 'Meu estabelecimento')} · Últimos ${days} dias · ${new Date().toLocaleDateString('pt-BR')}</p><div class="summary"><strong>Perdas estimadas: ${escapeHtml(money(cost))}</strong> · ${wastes.length} ocorrência(s)</div><table><tr><th>Data</th><th>Alimento</th><th>Quantidade</th><th>Motivo</th><th>Custo</th></tr>${wastes.map(w => `<tr><td>${escapeHtml(new Date(w.createdAt).toLocaleDateString('pt-BR'))}</td><td>${escapeHtml(w.productName)}</td><td>${escapeHtml(amount(w.quantity))} ${escapeHtml(w.unit)}</td><td>${escapeHtml(w.reason)}</td><td>${escapeHtml(money(w.quantity*w.unitCost))}</td></tr>`).join('')}</table><p>Custos estimados com base no valor unitário cadastrado no momento de cada perda.</p></body></html>`;
  const result = await Print.printToFileAsync({ html });
  await Sharing.shareAsync(result.uri, { mimeType: 'application/pdf', dialogTitle: 'Compartilhar relatório em PDF' });
};
