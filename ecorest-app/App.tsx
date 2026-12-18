import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform,
  SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, AppState,
  TouchableOpacity, View, Image,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  amount, CATEGORIES, Category, Database, daysUntil,
  emptyDatabase, formatDate, money, numberFromInput, Product, productEmoji,
  REASONS, Reason, toInput, Unit, UNITS,
} from './src/data';
import { api, Account, AuthResponse, ApiError, RestaurantProfile, clearToken, loadToken, storeToken } from './src/api';
import { shareStockCsv, shareLossCsv, shareLossPdf } from './src/export';
import AuthScreen from './src/AuthScreen';

// Interface principal Android. Mantém o estado de navegação e coordena as ações
// da API; cálculos persistentes e autorização permanecem sob responsabilidade do servidor.
const GREEN = '#08764E';
const DEEP = '#094D39';
const MINT = '#E8F5EB';
const TEXT = '#16372E';
const MUTED = '#6C847B';
const BORDER = '#E1EAE4';
const BG = '#F7FAF7';
const ORANGE = '#F0A626';
const WELCOME_KEY = '@ecorest/started/v1';

type Tab = 'inicio' | 'estoque' | 'registro' | 'relatorios' | 'alertas' | 'historico' | 'perfil';
type Period = '7 dias' | '30 dias' | '90 dias';
type MovementKind = 'entrada' | 'consumo';
type ProductForm = { name: string; category: Category; unit: Unit; quantity: string; minQuantity: string; unitCost: string; expiration: string };
const emptyForm = (): ProductForm => ({ name: '', category: 'Hortifruti', unit: 'kg', quantity: '', minQuantity: '', unitCost: '', expiration: '' });

function Txt({ children, size = 14, bold = false, color = TEXT, style }: {
  children: React.ReactNode; size?: number; bold?: boolean; color?: string; style?: any;
}) {
  return <Text style={[{ fontSize: size, color, fontWeight: bold ? '700' : '400' }, style]}>{children}</Text>;
}

function Card({ children, style }: { children: React.ReactNode; style?: any }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

function Action({ children, onPress, light = false, disabled = false, compact = false }: {
  children: React.ReactNode; onPress: () => void; light?: boolean; disabled?: boolean; compact?: boolean;
}) {
  return (
    <TouchableOpacity activeOpacity={0.85} onPress={onPress} disabled={disabled} style={[
      styles.action, light && styles.lightAction, compact && { paddingVertical: 10, paddingHorizontal: 14 },
      disabled && { opacity: 0.45 },
    ]}>
      <Txt color={light ? GREEN : '#FFF'} bold size={compact ? 12 : 14}>{children}</Txt>
    </TouchableOpacity>
  );
}

function Chip({ text, active, onPress }: { text: string; active: boolean; onPress: () => void }) {
  return <TouchableOpacity onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
    <Txt size={12} bold={active} color={active ? '#FFF' : MUTED}>{text}</Txt>
  </TouchableOpacity>;
}

function Caption({ children }: { children: React.ReactNode }) {
  return <Txt size={12} color={MUTED} style={{ marginBottom: 7 }}>{children}</Txt>;
}

function InputField({ label, value, onChangeText, placeholder, keyboardType = 'default' }: {
  label: string; value: string; onChangeText: (v: string) => void;
  placeholder?: string; keyboardType?: 'default' | 'decimal-pad' | 'numeric';
}) {
  return <View style={{ marginBottom: 15 }}>
    <Caption>{label}</Caption>
    <TextInput
      value={value} onChangeText={onChangeText} placeholder={placeholder}
      keyboardType={keyboardType} placeholderTextColor="#A2B2A8"
      style={styles.input} autoCapitalize={keyboardType === 'default' ? 'sentences' : 'none'}
    />
  </View>;
}

function Heading({ title, subtitle }: { title: string; subtitle?: string }) {
  return <View style={{ marginBottom: 20 }}>
    <Txt bold size={24} color={DEEP}>{title}</Txt>
    {subtitle ? <Txt color={MUTED} size={13} style={{ marginTop: 5 }}>{subtitle}</Txt> : null}
  </View>;
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <Txt bold size={16} style={{ marginBottom: 13, marginTop: 5 }}>{children}</Txt>;
}

function ProgressRow({ label, amountValue, max, subtitle }: { label: string; amountValue: number; max: number; subtitle?: string }) {
  return <View style={{ marginBottom: 13 }}>
    <View style={styles.between}>
      <Txt size={12} bold>{label}</Txt>
      <Txt size={12} color={MUTED}>{subtitle || money(amountValue)}</Txt>
    </View>
    <View style={styles.track}><View style={[styles.trackFill, { width: `${Math.max(0, Math.min(100, max > 0 ? (amountValue / max) * 100 : 0))}%` }]} /></View>
  </View>;
}

// Componente raiz: inicialização de sessão, atualização do estoque e telas.
// Não trate valores calculados apenas na interface como fonte de verdade.
export default function App() {
  const [db, setDb] = useState<Database>(() => emptyDatabase());
  const [account, setAccount] = useState<Account | null>(null);
  const [profile, setProfile] = useState<RestaurantProfile | null>(null);
  const [profileDraft, setProfileDraft] = useState({ name: '', restaurantName: '', phone: '', operationType: 'Restaurante' as RestaurantProfile['operationType'] });
  const [busy, setBusy] = useState(false);
  const [bootError, setBootError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [started, setStarted] = useState(false);
  const [tab, setTab] = useState<Tab>('inicio');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('Todos');
  const [period, setPeriod] = useState<Period>('30 dias');
  const [productModal, setProductModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ProductForm>(emptyForm());
  const [movementProduct, setMovementProduct] = useState<Product | null>(null);
  const [movementType, setMovementType] = useState<MovementKind>('entrada');
  const [movementQty, setMovementQty] = useState('');
  const [wasteProductId, setWasteProductId] = useState<string | null>(null);
  const [wasteQty, setWasteQty] = useState('');
  const [wasteReason, setWasteReason] = useState<Reason>('Produção em excesso');

  const bootstrap = async () => {
    setLoaded(false);
    setBootError('');
    try {
      const token = await loadToken();
      const intro = await AsyncStorage.getItem(WELCOME_KEY);
      if (intro === 'yes') setStarted(true);
      if (token) {
        const [auth, state, info] = await Promise.all([api.me(), api.state(), api.profile()]);
        setAccount(auth.user);
        setDb(state);
        setProfile(info.profile);
        setProfileDraft({name: info.profile.name, restaurantName: info.profile.restaurantName, phone: info.profile.phone, operationType: info.profile.operationType});
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        await clearToken();
        setAccount(null);
      } else {
        setBootError((e as Error).message);
      }
    } finally { setLoaded(true); }
  };

  useEffect(() => { void bootstrap(); }, []);

  const refresh = async () => {
    try {
      const [state, info] = await Promise.all([api.state(), api.profile()]);
      setDb(state);
      setProfile(info.profile);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        await clearToken();
        setAccount(null);
        Alert.alert('Sessão encerrada', 'Entre novamente para continuar.');
      } else throw e;
    }
  };

  // Recarrega o estoque periodicamente, inclusive quando o aparelho volta ao app.
  useEffect(() => {
    if (!account) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void refresh().catch(() => {});
    }, 20000);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh().catch(() => {});
    });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [account?.id]);

  const authenticated = async (result: AuthResponse) => {
    await storeToken(result.token);
    try {
      const [state, info] = await Promise.all([api.state(), api.profile()]);
      setAccount(result.user);
      setDb(state);
      setProfile(info.profile);
      setProfileDraft({name: info.profile.name, restaurantName: info.profile.restaurantName, phone: info.profile.phone, operationType: info.profile.operationType});
      setTab('inicio');
    } catch (e) { await clearToken(); throw e; }
  };

  const logout = async () => {
    try { await api.logout(); } catch { /* A sessao local sempre sera encerrada. */ }
    await clearToken();
    setAccount(null);
    setDb(emptyDatabase());
    setProfile(null);
    setStarted(false);
    setTab('inicio');
  };

  const mutate = async (operation: () => Promise<unknown>, onSuccess?: () => void) => {
    if (busy) return;
    setBusy(true);
    try {
      await operation();
      await refresh();
      onSuccess?.();
    } catch (e) { Alert.alert('Operação não concluída', (e as Error).message); }
    finally { setBusy(false); }
  };

  const selectedWasteProduct = db.products.find(p => p.id === wasteProductId) || null;
  const lossesInPeriod = useMemo(() => {
    const days = period === '7 dias' ? 7 : period === '30 dias' ? 30 : 90;
    const cutoff = Date.now() - days * 86400000;
    return db.wastes.filter(w => new Date(w.createdAt).getTime() >= cutoff);
  }, [db.wastes, period]);
  const periodCost = lossesInPeriod.reduce((sum, w) => sum + w.quantity * w.unitCost, 0);
  const periodEvents = lossesInPeriod.length;
  const daysInPeriod = period === '7 dias' ? 7 : period === '30 dias' ? 30 : 90;
  const stockCost = db.products.reduce((sum, p) => sum + p.quantity * p.unitCost, 0);
  const expiring = db.products.filter(p => {
    const days = daysUntil(p.expiration);
    return days !== null && days <= 7 && p.quantity > 0;
  }).sort((a, b) => (daysUntil(a.expiration) ?? 999) - (daysUntil(b.expiration) ?? 999));
  const lowStock = db.products.filter(p => p.quantity <= p.minQuantity);
  const warningCount = expiring.length + lowStock.length;
  const filteredProducts = db.products.filter(p => (category === 'Todos' || p.category === category) && p.name.toLowerCase().includes(search.toLowerCase().trim()));
  const lossCosts = db.wastes.reduce((sum, w) => sum + w.quantity * w.unitCost, 0);
  const recentLosses = [...db.wastes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const wasteValue = selectedWasteProduct ? numberFromInput(wasteQty) * selectedWasteProduct.unitCost : 0;

  const begin = async () => {
    setStarted(true);
    try { await AsyncStorage.setItem(WELCOME_KEY, 'yes'); } catch { /* a sessão atual continua */ }
  };

  const startNewProduct = (p?: Product) => {
    setEditingId(p?.id ?? null);
    setForm(p ? {
      name: p.name, category: p.category, unit: p.unit, quantity: toInput(p.quantity),
      minQuantity: toInput(p.minQuantity), unitCost: toInput(p.unitCost), expiration: p.expiration,
    } : emptyForm());
    setProductModal(true);
  };

  const saveProduct = async () => {
    const name = form.name.trim();
    const quantity = numberFromInput(form.quantity);
    const minQuantity = numberFromInput(form.minQuantity);
    const unitCost = numberFromInput(form.unitCost);
    if (!name || !form.quantity.trim() || !form.minQuantity.trim() || !form.unitCost.trim() ||
        ![quantity, minQuantity, unitCost].every(Number.isFinite) || quantity < 0 || minQuantity < 0 || unitCost < 0) {
      return Alert.alert('Confira os dados', 'Informe um nome e valores numéricos maiores ou iguais a zero.');
    }
    if (form.expiration.trim() && daysUntil(form.expiration.trim()) === null) return Alert.alert('Validade inválida', 'Use o formato AAAA-MM-DD.');
    await mutate(() => api.saveProduct(editingId, {
      name, category: form.category, unit: form.unit, quantity, minQuantity, unitCost, expiration: form.expiration.trim(),
    }), () => setProductModal(false));
  };

  const deleteProduct = () => {
    if (!editingId) return;
    Alert.alert('Excluir alimento?', 'O alimento será removido do estoque, mas o histórico das perdas permanecerá salvo.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => void mutate(() => api.deleteProduct(editingId), () => {
        if (wasteProductId === editingId) setWasteProductId(null);
        setProductModal(false);
      }) },
    ]);
  };

  const openMovement = (p: Product, kind: MovementKind) => {
    setMovementProduct(p);
    setMovementType(kind);
    setMovementQty('');
  };

  const saveMovement = async () => {
    if (!movementProduct || !movementQty.trim()) return Alert.alert('Quantidade', 'Informe a quantidade.');
    const qty = numberFromInput(movementQty);
    if (!Number.isFinite(qty) || qty <= 0) return Alert.alert('Quantidade', 'Informe um valor maior que zero.');
    await mutate(() => api.movement(movementProduct.id, movementType, qty), () => {
      setMovementProduct(null);
      Alert.alert('Movimentação registrada', movementType === 'entrada' ? 'Entrada adicionada ao estoque.' : 'Consumo registrado sem contabilizar desperdício.');
    });
  };

  const registerWaste = async () => {
    if (!selectedWasteProduct) return Alert.alert('Alimento', 'Selecione um alimento do estoque.');
    const qty = numberFromInput(wasteQty);
    if (!wasteQty.trim() || !Number.isFinite(qty) || qty <= 0) return Alert.alert('Quantidade', 'Informe um valor maior que zero.');
    const chosen = selectedWasteProduct;
    // Valor final e limite disponivel sempre conferidos na API (outros celulares podem editar simultaneamente).
    await mutate(() => api.waste(chosen.id, wasteReason, qty), () => {
      setWasteQty(''); setWasteProductId(null);
      Alert.alert('Desperdício registrado', `${amount(qty)} ${chosen.unit} removido(s) do estoque. Confira o relatório para ver o custo.`, [
        { text: 'Ver início', onPress: () => setTab('inicio') }, { text: 'Novo registro' },
      ]);
    });
  };

  const restoreExample = () => Alert.alert('Restaurar demonstração?', 'Os registros da SUA CONTA serão substituídos por alimentos fictícios. Essa ação não pode ser desfeita.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Restaurar', style: 'destructive', onPress: () => void mutate(() => api.demo(), () => {
      setWasteProductId(null); setTab('inicio');
    }) },
  ]);
  const clearAll = () => Alert.alert('Iniciar estoque vazio?', 'Os produtos, movimentos e desperdícios da SUA CONTA serão apagados permanentemente.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar dados', style: 'destructive', onPress: () => void mutate(() => api.clear(), () => {
      setWasteProductId(null); setTab('estoque');
    }) },
  ]);

  const categorySelector = () => <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, paddingBottom: 5 }}>
    {['Todos', ...CATEGORIES].map(c => <Chip key={c} text={c} active={category === c} onPress={() => setCategory(c)} />)}
  </ScrollView>;

  const renderWelcome = () => <ScrollView contentContainerStyle={styles.welcomeContent}>
<Image source={require('./assets/logo-full.png')} style={{ width: 235, height: 225 }} resizeMode="contain" />
    <Txt color={GREEN} size={13} bold>Menos desperdício. Mais sabor.</Txt>
    <View style={{ height: 36 }} />
    <Txt size={24} bold color={DEEP} style={{ textAlign: 'center' }}>Bem-vindo ao EcoRest!</Txt>
    <Txt color={MUTED} style={{ textAlign: 'center', lineHeight: 23, marginTop: 12, marginBottom: 28 }}>
      Controle alimentos, registre desperdícios e acompanhe os custos da sua cozinha.
    </Txt>
    <Card style={{ width: '100%' }}>
      {[
        ['🌿', 'Reduza o desperdício de alimentos'],
        ['📦', 'Acompanhe o estoque e as validades'],
        ['📊', 'Descubra onde estão os maiores custos'],
      ].map(([icon, label]) => <View key={label} style={[styles.inline, { paddingVertical: 11 }]}>
        <Txt size={22}>{icon}</Txt><Txt size={14} style={{ flex: 1 }}>{label}</Txt>
      </View>)}
    </Card>
    <View style={{ height: 26 }} />
    <View style={{ width: '100%' }}><Action onPress={begin}>Começar</Action></View>
    <Txt size={11} color={MUTED} style={{ textAlign: 'center', marginTop: 17 }}>É necessário ter internet para acessar e sincronizar os dados da sua conta.</Txt>
  </ScrollView>;

  const renderHome = () => <>
    <Heading title={`Olá, ${account?.name.split(' ')[0] || 'Chef'}! 👋`} subtitle={profile?.restaurantName || 'Confira o resumo da sua cozinha hoje.'} />
    {db.demo ? <View style={styles.demoBanner}><Txt size={12} color={DEEP}>🧪 Modo demonstração · os dados iniciais são exemplos</Txt></View> : null}
    <View style={styles.statRow}>
      <Card style={styles.statCard}>
        <Txt size={24}>💸</Txt><Caption>Perdas registradas</Caption>
        <Txt size={22} bold color={DEEP}>{money(lossCosts)}</Txt>
        <Txt size={11} color={MUTED}>Total histórico</Txt>
      </Card>
      <Card style={styles.statCard}>
        <Txt size={24}>📦</Txt><Caption>Valor em estoque</Caption>
        <Txt size={22} bold color={DEEP}>{money(stockCost)}</Txt>
        <Txt size={11} color={MUTED}>{db.products.length} alimentos</Txt>
      </Card>
    </View>
    <TouchableOpacity onPress={() => setTab('alertas')} style={[styles.notice, { backgroundColor: '#FFF6E3' }]}>
      <Txt size={23}>⚠️</Txt>
      <View style={{ flex: 1 }}>
        <Txt size={13} bold>{warningCount ? `${warningCount} alerta(s) precisam de atenção` : 'Seu estoque está em dia!'}</Txt>
        <Txt size={11} color={MUTED}>Validade e quantidade mínima</Txt>
      </View>
      <Txt color={ORANGE} bold>›</Txt>
    </TouchableOpacity>
    <SectionTitle>Estoque de alimentos</SectionTitle>
    <TextInput style={styles.input} placeholder="🔎  Buscar alimento..." placeholderTextColor="#A0AEA6" value={search} onChangeText={setSearch} />
    <View style={{ height: 11 }} />
    {categorySelector()}
    <View style={{ height: 12 }} />
    {filteredProducts.length ? filteredProducts.slice(0, 5).map(p => <TouchableOpacity key={p.id} onPress={() => { setTab('estoque'); setSearch(p.name); }} style={styles.item}>
      <View style={styles.emojiCircle}><Txt size={24}>{productEmoji(p.name, p.category)}</Txt></View>
      <View style={{ flex: 1 }}><Txt bold>{p.name}</Txt><Txt size={11} color={MUTED}>{p.category} · Validade: {formatDate(p.expiration)}</Txt></View>
      <View style={{ alignItems: 'flex-end' }}><Txt bold size={14}>{amount(p.quantity)} {p.unit}</Txt><Txt size={11} color={p.quantity <= p.minQuantity ? '#BC6C14' : GREEN}>{p.quantity <= p.minQuantity ? 'Estoque baixo' : 'Disponível'}</Txt></View>
    </TouchableOpacity>) : <Card><Txt color={MUTED}>Nenhum alimento encontrado.</Txt></Card>}
    <View style={{ height: 12 }} />
    <Action light onPress={() => { setTab('estoque'); setSearch(''); setCategory('Todos'); }}>Ver estoque completo</Action>
    <SectionTitle>Últimos desperdícios</SectionTitle>
    {recentLosses.slice(0, 3).map(w => <Card key={w.id} style={{ marginBottom: 9 }}>
      <View style={styles.between}><Txt bold>{w.productName}</Txt><Txt bold color="#B95B2E">− {money(w.quantity * w.unitCost)}</Txt></View>
      <Txt size={12} color={MUTED}>{amount(w.quantity)} {w.unit} · {w.reason}</Txt>
    </Card>)}
    {!recentLosses.length ? <Txt color={MUTED}>Nenhuma perda registrada ainda.</Txt> : null}
  </>;

  const renderStock = () => <>
    <Heading title="Meu estoque" subtitle="Controle alimentos, entradas e saídas." />
    <Card style={{ backgroundColor: MINT, marginBottom: 13 }}>
      <Txt color={DEEP} size={12}>Valor estimado dos produtos</Txt>
      <Txt size={26} bold color={GREEN}>{money(stockCost)}</Txt>
      <Txt size={12} color={MUTED}>{db.products.length} itens cadastrados</Txt>
    </Card>
    <Action onPress={() => startNewProduct()}>＋ Cadastrar alimento</Action>
    <View style={{ height: 10 }} />
    <Action light compact onPress={() => void shareStockCsv(db).catch(e => Alert.alert('CSV', e.message))}>↓ Exportar estoque CSV</Action>
    <View style={{ height: 16 }} />
    <TextInput style={styles.input} placeholder="🔎  Buscar por nome..." placeholderTextColor="#A0AEA6" value={search} onChangeText={setSearch} />
    <View style={{ height: 11 }} />
    {categorySelector()}
    <View style={{ height: 12 }} />
    {filteredProducts.length ? filteredProducts.map(p => {
      const days = daysUntil(p.expiration);
      return <Card key={p.id} style={{ marginBottom: 12 }}>
        <View style={styles.inline}>
          <View style={styles.emojiCircle}><Txt size={25}>{productEmoji(p.name, p.category)}</Txt></View>
          <View style={{ flex: 1 }}>
            <Txt bold size={15}>{p.name}</Txt>
            <Txt size={11} color={MUTED}>{p.category} · {money(p.unitCost)}/{p.unit}</Txt>
            <Txt size={11} color={days !== null && days <= 3 ? '#BD6033' : MUTED}>Validade: {formatDate(p.expiration)}</Txt>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Txt size={18} bold color={p.quantity <= p.minQuantity ? '#BD6033' : DEEP}>{amount(p.quantity)}</Txt>
            <Txt size={11} color={MUTED}>{p.unit}</Txt>
          </View>
        </View>
        <View style={[styles.between, { marginTop: 14, gap: 8 }]}>
          <View style={{ flex: 1 }}><Action light compact onPress={() => openMovement(p, 'entrada')}>＋ Entrada</Action></View>
          <View style={{ flex: 1 }}><Action light compact onPress={() => openMovement(p, 'consumo')}>− Consumo</Action></View>
          <TouchableOpacity onPress={() => startNewProduct(p)} style={styles.editButton}><Txt color={GREEN} bold size={12}>Editar</Txt></TouchableOpacity>
        </View>
      </Card>;
    }) : <Card><Txt color={MUTED}>Nenhum produto encontrado. Cadastre o primeiro alimento!</Txt></Card>}
    <Txt size={11} color={MUTED} style={{ marginTop: 8, lineHeight: 17 }}>Saída por consumo é diferente de perda. Para registrar desperdício, utilize o botão + do menu inferior.</Txt>
  </>;

  const renderWaste = () => <>
    <Heading title="Registrar desperdício" subtitle="Informe o alimento, a quantidade e o motivo." />
    <Card>
      <Txt bold size={14} style={{ marginBottom: 12 }}>1. Selecione o alimento</Txt>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
        {db.products.map(p => <Chip key={p.id} text={`${productEmoji(p.name, p.category)} ${p.name}`} active={wasteProductId === p.id} onPress={() => { setWasteProductId(p.id); setWasteQty(''); }} />)}
      </ScrollView>
      {!db.products.length ? <Txt size={12} color={MUTED}>Cadastre alimentos no estoque antes de registrar perdas.</Txt> : null}
      {selectedWasteProduct ? <View style={[styles.notice, { marginTop: 14 }]}>
        <Txt size={20}>{productEmoji(selectedWasteProduct.name, selectedWasteProduct.category)}</Txt>
        <View style={{ flex: 1 }}>
          <Txt bold>{selectedWasteProduct.name}</Txt>
          <Txt size={12} color={MUTED}>Disponível: {amount(selectedWasteProduct.quantity)} {selectedWasteProduct.unit}</Txt>
        </View>
      </View> : null}
      <View style={{ height: 19 }} />
      <Txt bold size={14} style={{ marginBottom: 10 }}>2. Quantidade desperdiçada</Txt>
      <InputField label={`Quantidade ${selectedWasteProduct ? `(${selectedWasteProduct.unit})` : ''}`} value={wasteQty} onChangeText={setWasteQty} placeholder="Ex.: 2,5" keyboardType="decimal-pad" />
      <Txt bold size={14} style={{ marginBottom: 12 }}>3. Motivo do desperdício</Txt>
      {REASONS.map(r => <TouchableOpacity key={r} onPress={() => setWasteReason(r)} style={styles.radioRow}>
        <View style={[styles.radio, wasteReason === r && styles.radioSelected]}>{wasteReason === r ? <View style={styles.radioDot} /> : null}</View>
        <Txt size={13}>{r}</Txt>
      </TouchableOpacity>)}
      <View style={{ height: 16 }} />
      <Txt bold size={14} style={{ marginBottom: 11 }}>4. Valor estimado da perda</Txt>
      <View style={styles.valueBox}><Txt bold size={22} color={GREEN}>{selectedWasteProduct && Number.isFinite(wasteValue) && wasteValue >= 0 ? money(wasteValue) : money(0)}</Txt></View>
      <View style={{ height: 19 }} />
      <Action disabled={!selectedWasteProduct} onPress={registerWaste}>Registrar perda</Action>
    </Card>
    <Card style={{ marginTop: 15, backgroundColor: MINT }}>
      <View style={styles.inline}><Txt size={24}>🌿</Txt><Txt size={12} color={DEEP} style={{ flex: 1, lineHeight: 19 }}>Toda perda registrada diminui o estoque e entra automaticamente nos relatórios.</Txt></View>
    </Card>
  </>;

  const renderReports = () => {
    const byProduct = new Map<string, number>();
    const byReason = new Map<string, number>();
    lossesInPeriod.forEach(w => {
      byProduct.set(w.productName, (byProduct.get(w.productName) || 0) + w.quantity * w.unitCost);
      byReason.set(w.reason, (byReason.get(w.reason) || 0) + w.quantity * w.unitCost);
    });
    const productRows = [...byProduct.entries()].sort((a, b) => b[1] - a[1]);
    const reasonRows = [...byReason.entries()].sort((a, b) => b[1] - a[1]);
    const days = period === '7 dias' ? 7 : period === '30 dias' ? 30 : 90;
    const fromDate = new Date(Date.now() - days * 86400000).toLocaleDateString('pt-BR');
    const toDate = new Date().toLocaleDateString('pt-BR');
    return <>
      <Heading title="Relatórios" subtitle="Entenda as perdas e melhore as decisões." />
      <View style={{ flexDirection: 'row', gap: 9, marginBottom: 14 }}>
        <View style={{ flex: 1 }}><Action light compact onPress={() => void shareLossCsv(lossesInPeriod).catch(e => Alert.alert('Exportação', e.message))}>↓ CSV</Action></View>
        <View style={{ flex: 1 }}><Action light compact onPress={() => void shareLossPdf(lossesInPeriod, profile?.restaurantName || 'EcoRest', daysInPeriod).catch(e => Alert.alert('PDF', e.message))}>▤ PDF</Action></View>
      </View>
      <View style={[styles.inline, { marginBottom: 15 }]}>
        {(['7 dias', '30 dias', '90 dias'] as Period[]).map(p => <View key={p} style={{ flex: 1 }}><Chip text={p} active={period === p} onPress={() => setPeriod(p)} /></View>)}
      </View>
      <Txt size={12} color={MUTED} style={{ marginBottom: 13 }}>{fromDate} a {toDate}</Txt>
      <View style={styles.statRow}>
        <Card style={styles.statCard}>
          <Caption>Total de perdas</Caption>
          <Txt bold size={21} color={DEEP}>{money(periodCost)}</Txt>
          <Txt size={11} color={MUTED}>Custo estimado</Txt>
        </Card>
        <Card style={styles.statCard}>
          <Caption>Registros</Caption>
          <Txt bold size={23} color={DEEP}>{periodEvents}</Txt>
          <Txt size={11} color={MUTED}>Ocorrências no período</Txt>
        </Card>
      </View>
      <Card style={{ marginBottom: 14 }}>
        <SectionTitle>Alimentos com maior perda</SectionTitle>
        {productRows.length ? productRows.slice(0, 6).map(([label, val]) =>
          <ProgressRow key={label} label={label} amountValue={val} max={productRows[0][1]} />
        ) : <Txt size={13} color={MUTED}>Sem registros nesse período.</Txt>}
      </Card>
      <Card style={{ marginBottom: 14 }}>
        <SectionTitle>Motivos das perdas</SectionTitle>
        {reasonRows.length ? reasonRows.map(([label, val]) =>
          <ProgressRow key={label} label={label} amountValue={val} max={periodCost} subtitle={`${Math.round((val / (periodCost || 1)) * 100)}%`} />
        ) : <Txt size={13} color={MUTED}>Sem dados para analisar.</Txt>}
      </Card>
      <Card style={{ backgroundColor: MINT }}>
        <View style={styles.inline}>
          <Txt size={25}>💡</Txt>
          <View style={{ flex: 1 }}>
            <Txt bold color={DEEP} size={14}>Sugestão do EcoRest</Txt>
            <Txt size={12} color={DEEP} style={{ lineHeight: 18, marginTop: 5 }}>
              {reasonRows.length ? `O maior custo está ligado a “${reasonRows[0][0]}”. Revise os processos para reduzir esse tipo de perda.` : 'Comece registrando desperdícios para receber recomendações com base nos seus dados.'}
            </Txt>
          </View>
        </View>
      </Card>
      <Txt size={11} color={MUTED} style={{ marginTop: 16, lineHeight: 17 }}>Os indicadores representam valores estimados, calculados pelo custo unitário registrado no momento de cada perda. Quantidades em unidades diferentes não são somadas.</Txt>
    </>;
  };

  const renderAlerts = () => <>
    <Heading title="Alertas e dicas" subtitle="Antecipe problemas e evite desperdícios." />
    <View style={styles.notice}><Txt size={23}>🔔</Txt><View style={{ flex: 1 }}><Txt bold>{warningCount} alerta(s) ativo(s)</Txt><Txt size={12} color={MUTED}>Validades próximas e estoques baixos</Txt></View></View>
    <SectionTitle>Próximos do vencimento</SectionTitle>
    {expiring.length ? expiring.map(p => {
      const days = daysUntil(p.expiration) ?? 0;
      const message = days < 0 ? `Vencido há ${Math.abs(days)} dia(s)` : days === 0 ? 'Vence hoje' : `Vence em ${days} dia(s)`;
      return <Card key={p.id} style={{ marginBottom: 10, backgroundColor: '#FFF5F2' }}>
        <View style={styles.inline}><Txt size={25}>{productEmoji(p.name, p.category)}</Txt><View style={{ flex: 1 }}><Txt bold>{p.name}</Txt><Txt size={12} color="#B05034">{message} · {amount(p.quantity)} {p.unit}</Txt></View></View>
      </Card>;
    }) : <Card><Txt size={13} color={MUTED}>Nenhum produto vencendo nos próximos 7 dias.</Txt></Card>}
    <SectionTitle>Estoque abaixo do mínimo</SectionTitle>
    {lowStock.length ? lowStock.map(p => <Card key={p.id} style={{ marginBottom: 10, backgroundColor: '#FFF9EB' }}>
      <View style={styles.inline}><Txt size={24}>📦</Txt><View style={{ flex: 1 }}><Txt bold>{p.name}</Txt><Txt size={12} color={MUTED}>Atual: {amount(p.quantity)} {p.unit} · Mínimo: {amount(p.minQuantity)} {p.unit}</Txt></View></View>
      <TouchableOpacity onPress={() => { setTab('estoque'); setSearch(p.name); setCategory('Todos'); }}><Txt color={GREEN} bold size={12} style={{ marginTop: 10 }}>Ir para estoque ›</Txt></TouchableOpacity>
    </Card>) : <Card><Txt size={13} color={MUTED}>Nenhum produto abaixo da quantidade mínima.</Txt></Card>}
    <SectionTitle>Dica de economia</SectionTitle>
    <Card style={{ backgroundColor: '#EAF5FF' }}>
      <View style={styles.inline}><Txt size={28}>💡</Txt><Txt size={13} style={{ flex: 1, lineHeight: 20 }}>Utilize primeiro os alimentos com vencimento mais próximo (método PVPS: primeiro que vence, primeiro que sai).</Txt></View>
    </Card>
    <SectionTitle>Conta e dados</SectionTitle>
    <Card>
      <Txt size={13} color={MUTED} style={{ marginBottom: 13 }}>Dados armazenados no servidor e vinculados à sua conta. Para visualizar alterações feitas em outro aparelho, atualize a tela.</Txt>
      <Txt size={13} bold color={DEEP} style={{ marginBottom: 8 }}>Conta: {account?.name}</Txt>
      <Txt size={12} color={MUTED} style={{ marginBottom: 13 }}>{account?.email}</Txt>
      <Action light onPress={() => void refresh().catch(e => Alert.alert('Sem conexão', e.message))}>↻ Atualizar dados do servidor</Action>
      <View style={{ height: 9 }} />
      <Action light onPress={restoreExample}>Restaurar dados de demonstração</Action>
      <View style={{ height: 9 }} />
      <Action light onPress={clearAll}>Começar com estoque vazio</Action>
      <View style={{ height: 9 }} />
      <Action light onPress={() => void logout()}>Sair da conta</Action>
    </Card>
  </>;

  const renderHistory = () => {
    const rows = [
      ...db.movements.map(m => ({id:m.id, productName:m.productName, quantity:m.quantity, unit:m.unit, createdAt:m.createdAt, title:m.kind === 'entrada' ? 'Entrada' : 'Consumo', subtitle: m.kind === 'entrada' ? 'Reposição de estoque' : 'Saída normal', cost: null as number | null})),
      ...db.wastes.map(w => ({id:w.id, productName:w.productName, quantity:w.quantity, unit:w.unit, createdAt:w.createdAt, title:'Desperdício', subtitle:w.reason, cost:w.quantity*w.unitCost as number | null})),
    ].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
    return <>
      <Heading title="Histórico" subtitle="Entradas, consumo normal e perdas registradas." />
      {rows.length ? rows.slice(0, 150).map(row => <Card key={row.id} style={{ marginBottom: 9 }}>
        <View style={styles.between}><Txt size={14} bold>{row.productName}</Txt><Txt size={11} bold color={row.cost !== null ? '#B75140' : GREEN}>{row.title}</Txt></View>
        <Txt size={12} color={MUTED} style={{ marginTop: 5 }}>{row.subtitle}</Txt>
        <View style={[styles.between, { marginTop: 10 }]}><Txt size={12}>{row.title==='Entrada'?'+':'−'}{amount(row.quantity)} {row.unit}</Txt><Txt size={12} color={MUTED}>{new Date(row.createdAt).toLocaleString('pt-BR')}</Txt></View>
        {row.cost !== null ? <Txt size={12} bold color="#B75140" style={{ marginTop: 4 }}>Custo estimado: {money(row.cost)}</Txt> : null}
      </Card>) : <Card><Txt color={MUTED}>Ainda não há movimentações.</Txt></Card>}
    </>;
  };
  const operationOptions: RestaurantProfile['operationType'][] = ['Restaurante','Hotel / Pousada','Bar / Cafeteria','Cozinha industrial','Outros'];
  const saveProfile = () => {
    if (!profileDraft.name.trim() || !profileDraft.restaurantName.trim()) return Alert.alert('Perfil', 'Informe responsável e estabelecimento.');
    void mutate(() => api.updateProfile(profileDraft), () => {
      setAccount(a => a ? { ...a, name: profileDraft.name.trim() } : null);
      Alert.alert('Perfil atualizado', 'As informações foram salvas no servidor.');
    });
  };
  const renderProfile = () => <>
    <Heading title="Estabelecimento" subtitle="Perfil sincronizado em todos os seus dispositivos." />
    <Card style={{ marginBottom: 14 }}>
      <InputField label="Nome do responsável" value={profileDraft.name} onChangeText={v => setProfileDraft(p => ({...p,name:v}))} />
      <InputField label="Nome do restaurante ou hotel" value={profileDraft.restaurantName} onChangeText={v => setProfileDraft(p => ({...p,restaurantName:v}))} />
      <InputField label="Telefone" value={profileDraft.phone} onChangeText={v => setProfileDraft(p => ({...p,phone:v}))} />
      <Caption>Tipo de operação</Caption>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 15 }}>
        {operationOptions.map(kind => <Chip key={kind} text={kind} active={profileDraft.operationType === kind} onPress={() => setProfileDraft(p => ({...p,operationType:kind}))} />)}
      </View>
      <Caption>Conta</Caption><Txt size={13} color={MUTED} style={{marginBottom:14}}>{account?.email}</Txt>
      <Action onPress={saveProfile}>Salvar perfil</Action>
    </Card>
    <Card style={{ marginBottom: 14 }}><SectionTitle>Movimentações</SectionTitle>
      <Txt size={12} color={MUTED} style={{ marginBottom: 10 }}>Acompanhe todo o histórico da sua conta.</Txt>
      <Action light onPress={() => setTab('historico')}>Abrir histórico</Action>
    </Card>
    <Card><SectionTitle>Sincronização e demonstração</SectionTitle>
      <Txt size={12} color={MUTED} style={{ marginBottom: 14 }}>Seus dados ficam no servidor. A internet é necessária para cadastrar, editar e consultar informações.</Txt>
      <Action light onPress={() => void refresh().catch(e => Alert.alert('Sem conexão', e.message))}>↻ Atualizar dados</Action>
      <View style={{ height: 9 }}/><Action light onPress={restoreExample}>Carregar dados fictícios</Action>
      <View style={{ height: 9 }}/><Action light onPress={clearAll}>Apagar dados da conta</Action>
      <View style={{ height: 9 }}/><Action light onPress={() => void logout()}>Sair da conta</Action>
    </Card>
  </>;

  const tabs: { id: Tab; icon: string; label: string }[] = [
    { id: 'inicio', icon: '⌂', label: 'Início' },
    { id: 'estoque', icon: '▤', label: 'Estoque' },
    { id: 'registro', icon: '+', label: 'Registrar' },
    { id: 'relatorios', icon: '▥', label: 'Relatórios' },
    { id: 'alertas', icon: '♧', label: 'Alertas' },
  ];

  if (!loaded) return <View style={[styles.screen, { justifyContent: 'center', alignItems: 'center' }]}><ActivityIndicator size="large" color={GREEN} /></View>;
  if (bootError) return <SafeAreaView style={[styles.safe, { justifyContent: 'center', padding: 30 }]}>
    <Heading title="Sem conexão com o EcoRest" subtitle={bootError} />
    <Action onPress={() => void bootstrap()}>Tentar novamente</Action>
    <View style={{ height: 12 }} />
    <Action light onPress={() => void logout().then(() => setBootError(''))}>Trocar de conta</Action>
  </SafeAreaView>;
  if (!account) return <AuthScreen onAuthenticated={authenticated} />;

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" />
    {!started ? renderWelcome() : <>
      <View style={styles.topBrand}>
        <Image source={require('./assets/brand.png')} style={{ width: 40, height: 40 }} resizeMode="contain" />
        <View style={{ flex: 1 }}><Txt bold size={19} color={DEEP}>EcoRest</Txt><Txt color={MUTED} size={10}>Menos desperdício. Mais sabor.</Txt></View>
        <TouchableOpacity onPress={() => setTab('perfil')} style={{ padding: 9 }} accessibilityLabel="Perfil do estabelecimento"><Txt size={21}>⚙</Txt></TouchableOpacity>
        <TouchableOpacity onPress={() => void refresh().catch(e => Alert.alert('Sem conexão', e.message))} style={{ padding: 9 }}>
          <Txt size={21}>↻</Txt>
          {warningCount > 0 ? <View style={styles.badgeDot} /> : null}
        </TouchableOpacity>
      </View>
      <ScrollView key={tab} style={styles.content} contentContainerStyle={{ padding: 18, paddingBottom: 28 }} keyboardShouldPersistTaps="handled">
        {tab === 'inicio' && renderHome()}
        {tab === 'estoque' && renderStock()}
        {tab === 'registro' && renderWaste()}
        {tab === 'relatorios' && renderReports()}
        {tab === 'alertas' && renderAlerts()}
        {tab === 'historico' && renderHistory()}
        {tab === 'perfil' && renderProfile()}
      </ScrollView>
      {busy ? <View style={{ position: 'absolute', bottom: 77, right: 17, backgroundColor: '#FFFFFFEE', borderRadius: 30, padding: 9 }}><ActivityIndicator color={GREEN}/></View> : null}
      <View style={styles.tabBar}>{tabs.map(t => <TouchableOpacity key={t.id} onPress={() => {
        if (t.id === 'estoque' || t.id === 'inicio') { setSearch(''); setCategory('Todos'); }
        setTab(t.id);
      }} style={styles.tabItem}>
        {t.id === 'registro' ? <View style={[styles.centerTab, tab === t.id && { backgroundColor: DEEP }]}><Txt size={28} bold color="#FFF">+</Txt></View> : <Txt size={26} bold color={tab === t.id ? GREEN : '#879B92'}>{t.icon}</Txt>}
        <Txt size={10} bold={tab === t.id} color={tab === t.id ? GREEN : MUTED}>{t.label}</Txt>
      </TouchableOpacity>)}</View>
    </>}

    <Modal visible={productModal} animationType="slide" transparent onRequestClose={() => setProductModal(false)}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalOverlay}>
        <View style={styles.modalBody}>
          <View style={styles.between}><Txt bold size={21}>{editingId ? 'Editar alimento' : 'Novo alimento'}</Txt><TouchableOpacity onPress={() => setProductModal(false)}><Txt size={26} color={MUTED}>×</Txt></TouchableOpacity></View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 20, paddingBottom: 22 }}>
            <InputField label="Nome do alimento *" value={form.name} onChangeText={v => setForm(f => ({ ...f, name: v }))} placeholder="Ex.: Tomate" />
            <Caption>Categoria</Caption>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, marginBottom: 16 }}>
              {CATEGORIES.map(c => <Chip key={c} text={c} active={form.category === c} onPress={() => setForm(f => ({ ...f, category: c }))} />)}
            </ScrollView>
            <Caption>Unidade de medida</Caption>
            <View style={[styles.inline, { marginBottom: 14 }]}>{UNITS.map(u => <Chip key={u} text={u} active={form.unit === u} onPress={() => setForm(f => ({ ...f, unit: u }))} />)}</View>
            <InputField label="Quantidade atual *" value={form.quantity} onChangeText={v => setForm(f => ({ ...f, quantity: v }))} placeholder="0" keyboardType="decimal-pad" />
            <InputField label="Estoque mínimo *" value={form.minQuantity} onChangeText={v => setForm(f => ({ ...f, minQuantity: v }))} placeholder="0" keyboardType="decimal-pad" />
            <InputField label="Custo por unidade em R$ *" value={form.unitCost} onChangeText={v => setForm(f => ({ ...f, unitCost: v }))} placeholder="Ex.: 12,50" keyboardType="decimal-pad" />
            <InputField label="Data de validade (AAAA-MM-DD)" value={form.expiration} onChangeText={v => setForm(f => ({ ...f, expiration: v }))} placeholder="Ex.: 2026-11-25" />
            <Action onPress={saveProduct}>{editingId ? 'Salvar alterações' : 'Cadastrar alimento'}</Action>
            {editingId ? <TouchableOpacity onPress={deleteProduct} style={{ alignItems: 'center', padding: 18 }}><Txt color="#B95046" bold>Excluir alimento</Txt></TouchableOpacity> : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>

    <Modal visible={Boolean(movementProduct)} animationType="fade" transparent onRequestClose={() => setMovementProduct(null)}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalOverlay}>
        <View style={[styles.modalBody, { maxHeight: '65%' }]}>
          <View style={styles.between}><Txt bold size={21}>{movementType === 'entrada' ? 'Entrada no estoque' : 'Saída por consumo'}</Txt><TouchableOpacity onPress={() => setMovementProduct(null)}><Txt size={26} color={MUTED}>×</Txt></TouchableOpacity></View>
          <View style={{ height: 20 }} />
          <Txt size={15} bold>{movementProduct?.name}</Txt>
          <Txt size={12} color={MUTED} style={{ marginTop: 3, marginBottom: 20 }}>Disponível: {amount(db.products.find(p => p.id === movementProduct?.id)?.quantity || 0)} {movementProduct?.unit}</Txt>
          <InputField label={`Quantidade (${movementProduct?.unit || ''})`} value={movementQty} onChangeText={setMovementQty} placeholder="Ex.: 2,5" keyboardType="decimal-pad" />
          <Action onPress={saveMovement}>{movementType === 'entrada' ? 'Confirmar entrada' : 'Confirmar consumo'}</Action>
          <Txt size={11} color={MUTED} style={{ marginTop: 13 }}>Consumo normal não será contabilizado como desperdício.</Txt>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG, paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0 },
  screen: { flex: 1, backgroundColor: BG },
  content: { flex: 1 },
  topBrand: { backgroundColor: '#FFF', borderBottomWidth: 1, borderBottomColor: BORDER, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingVertical: 11 },
  smallLogo: { width: 38, height: 38, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  badgeDot: { backgroundColor: '#DE6B34', width: 8, height: 8, borderRadius: 4, position: 'absolute', top: 5, right: 5 },
  card: { padding: 16, backgroundColor: '#FFF', borderRadius: 18, borderWidth: 1, borderColor: BORDER },
  action: { backgroundColor: GREEN, borderRadius: 13, padding: 14, minHeight: 45, alignItems: 'center', justifyContent: 'center' },
  lightAction: { backgroundColor: MINT },
  chip: { paddingVertical: 9, paddingHorizontal: 12, borderRadius: 22, backgroundColor: '#EFF4EF', borderWidth: 1, borderColor: BORDER, alignItems: 'center' },
  chipActive: { backgroundColor: GREEN, borderColor: GREEN },
  input: { borderWidth: 1, borderColor: BORDER, backgroundColor: '#FFF', borderRadius: 11, height: 47, fontSize: 14, paddingHorizontal: 13, color: TEXT },
  statRow: { flexDirection: 'row', gap: 10, marginBottom: 13 },
  statCard: { flex: 1, minHeight: 123, justifyContent: 'center', gap: 5, padding: 13 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  notice: { backgroundColor: MINT, borderRadius: 14, padding: 14, flexDirection: 'row', gap: 10, alignItems: 'center', marginBottom: 16 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFF', borderBottomWidth: 1, borderBottomColor: BORDER, paddingVertical: 13, paddingHorizontal: 9 },
  emojiCircle: { width: 44, height: 44, borderRadius: 22, backgroundColor: MINT, justifyContent: 'center', alignItems: 'center' },
  editButton: { paddingVertical: 12, paddingHorizontal: 5 },
  radioRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: '#ADBCB2', alignItems: 'center', justifyContent: 'center' },
  radioSelected: { borderColor: GREEN },
  radioDot: { backgroundColor: GREEN, width: 9, height: 9, borderRadius: 5 },
  valueBox: { padding: 15, backgroundColor: BG, borderWidth: 1, borderColor: BORDER, borderRadius: 11 },
  track: { marginTop: 8, height: 10, backgroundColor: '#EDF3ED', borderRadius: 5, overflow: 'hidden' },
  trackFill: { height: '100%', backgroundColor: '#37A778', borderRadius: 5 },
  demoBanner: { backgroundColor: '#FFF7E7', borderRadius: 9, padding: 9, marginBottom: 14 },
  tabBar: { flexDirection: 'row', height: 72, paddingTop: 6, paddingBottom: Platform.OS === 'ios' ? 8 : 5, backgroundColor: '#FFF', borderTopWidth: 1, borderTopColor: BORDER },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  centerTab: { backgroundColor: GREEN, height: 42, width: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  modalOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(3, 26, 18, .45)' },
  modalBody: { backgroundColor: '#FFF', maxHeight: '92%', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 23 },
  welcomeContent: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 30, paddingVertical: 35 },
  logoCircle: { width: 115, height: 115, backgroundColor: GREEN, borderRadius: 60, alignItems: 'center', justifyContent: 'center' },
});
