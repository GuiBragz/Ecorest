import React, { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, Image } from 'react-native';
import { api, AuthResponse } from './api';

type Mode = 'login' | 'register' | 'forgot' | 'reset';
const GREEN = '#08764E';
const DEEP = '#094D39';

// Fluxos de autenticação e recuperação de acesso do Android.
// As verificações de credenciais e códigos são feitas exclusivamente pela API.
export default function AuthScreen({ onAuthenticated }: { onAuthenticated: (result: AuthResponse) => Promise<void> }) {
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const submit = async () => {
    if (busy) return;
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) return Alert.alert('E-mail', 'Informe um e-mail válido.');
    if ((mode === 'login' || mode === 'register' || mode === 'reset') && password.length < 8) return Alert.alert('Senha', 'Use pelo menos 8 caracteres.');
    if (mode === 'register' && !name.trim()) return Alert.alert('Nome', 'Informe seu nome.');
    if (mode === 'reset' && !/^\d{6}$/.test(code.trim())) return Alert.alert('Código', 'Informe os 6 números recebidos.');
    setBusy(true);
    try {
      if (mode === 'login') await onAuthenticated(await api.login(e, password));
      if (mode === 'register') await onAuthenticated(await api.register(name.trim(), e, password));
      if (mode === 'forgot') {
        const result = await api.requestReset(e);
        Alert.alert('Recuperação solicitada', result.message);
        setMode('reset'); setPassword('');
      }
      if (mode === 'reset') {
        const result = await api.reset(e, code.trim(), password);
        Alert.alert('Senha redefinida', result.message);
        setCode(''); setPassword(''); setMode('login');
      }
    } catch (error) { Alert.alert('Não foi possível continuar', (error as Error).message); }
    finally { setBusy(false); }
  };

  const title = mode === 'login' ? 'Entre na sua conta' : mode === 'register' ? 'Crie sua conta' : mode === 'forgot' ? 'Recuperar acesso' : 'Defina uma nova senha';
  const subtitle = mode === 'login' ? 'Seu estoque acompanha você, onde estiver.' : mode === 'register' ? 'Seus dados ficarão salvos na sua conta.' : mode === 'forgot' ? 'Enviaremos um código para seu e-mail.' : 'Informe o código de 6 dígitos e escolha uma nova senha.';
  return <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={s.container} keyboardShouldPersistTaps="handled">
      <Image source={require('../assets/logo-full.png')} style={s.brandImage} resizeMode="contain" />
      <Text style={s.tagline}>Menos desperdício. Mais sabor.</Text>
      <View style={s.card}>
        <Text style={s.heading}>{title}</Text>
        <Text style={s.subtitle}>{subtitle}</Text>
        {mode === 'register' && <><Text style={s.label}>Seu nome</Text><TextInput style={s.input} value={name} onChangeText={setName} autoComplete="name" placeholder="Nome completo" maxLength={100}/></>}
        <Text style={s.label}>E-mail</Text>
        <TextInput style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder="voce@exemplo.com" maxLength={180}/>
        {mode === 'reset' && <><Text style={s.label}>Código de recuperação</Text><TextInput style={s.input} value={code} onChangeText={setCode} keyboardType="number-pad" placeholder="6 dígitos" maxLength={6}/></>}
        {mode !== 'forgot' && <>
          <Text style={s.label}>{mode === 'reset' ? 'Nova senha' : 'Senha'}</Text>
          <TextInput style={s.input} value={password} onChangeText={setPassword} secureTextEntry={!showPassword} autoCapitalize="none" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder="Mínimo de 8 caracteres"/>
          <TouchableOpacity onPress={() => setShowPassword(v => !v)} style={{ marginBottom: 12 }}><Text style={s.link}>{showPassword ? 'Ocultar senha' : 'Mostrar senha'}</Text></TouchableOpacity>
        </>}
        {mode === 'login' && <TouchableOpacity onPress={() => setMode('forgot')} style={{ alignSelf: 'flex-end', marginBottom: 19 }}><Text style={s.link}>Esqueci minha senha</Text></TouchableOpacity>}
        <TouchableOpacity style={[s.action, busy && { opacity: 0.6 }]} disabled={busy} onPress={submit}>
          {busy ? <ActivityIndicator color="#FFF"/> : <Text style={s.actionText}>{mode === 'login' ? 'Entrar' : mode === 'register' ? 'Criar conta' : mode === 'forgot' ? 'Enviar código' : 'Redefinir senha'}</Text>}
        </TouchableOpacity>
        <TouchableOpacity onPress={() => { setMode(mode === 'login' ? 'register' : 'login'); setPassword(''); }} style={s.switch}>
          <Text style={s.link}>{mode === 'login' ? 'Não tem conta? Cadastre-se' : 'Voltar para entrar'}</Text>
        </TouchableOpacity>
      </View>
      <Text style={s.footer}>Conexão com servidor necessária para acessar e sincronizar o estoque.</Text>
    </ScrollView>
  </KeyboardAvoidingView>;
}
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7FAF7' },
  container: { flexGrow: 1, justifyContent: 'center', padding: 24, paddingVertical: 42 },
  brandImage: { width: 180, height: 180, alignSelf: 'center', marginBottom: 4 },
  mark: { width: 76, height: 76, borderRadius: 38, backgroundColor: GREEN, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  markText: { color: '#FFF', fontSize: 44 },
  brand: { fontSize: 31, fontWeight: '800', color: DEEP, textAlign: 'center', marginTop: 13 },
  tagline: { color: GREEN, textAlign: 'center', fontSize: 12, marginBottom: 28 },
  card: { padding: 23, backgroundColor: '#FFF', borderRadius: 20, borderColor: '#E1EAE4', borderWidth: 1 },
  heading: { fontSize: 23, fontWeight: '700', color: DEEP },
  subtitle: { color: '#667C72', lineHeight: 20, marginTop: 6, marginBottom: 19, fontSize: 13 },
  label: { color: DEEP, fontWeight: '600', fontSize: 13, marginBottom: 7 },
  input: { borderWidth: 1, borderColor: '#DDE9DF', borderRadius: 11, paddingHorizontal: 13, height: 48, color: DEEP, marginBottom: 15, fontSize: 14 },
  action: { borderRadius: 12, backgroundColor: GREEN, height: 49, alignItems: 'center', justifyContent: 'center' },
  actionText: { color: '#FFF', fontWeight: '700', fontSize: 15 },
  switch: { alignItems: 'center', paddingTop: 18 },
  link: { color: GREEN, fontWeight: '600', fontSize: 13 },
  footer: { textAlign: 'center', color: '#71877A', marginTop: 22, fontSize: 11, lineHeight: 17 },
});
