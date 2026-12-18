# EcoRest — roteiro da apresentação de Hotelaria

## Explicação em linguagem simples

**EcoRest** é um aplicativo de gestão de estoque e desperdício para restaurantes e cozinhas de hotelaria. O objetivo é controlar os ingredientes disponíveis, evitar vencimentos e entender quanto custa descartar alimentos.

Ao criar uma conta, os dados são guardados no servidor, não apenas no celular. Isso permite entrar em outro dispositivo com o mesmo e-mail e senha, mantendo o estoque atualizado.

## Demonstração recomendada (5 a 7 minutos)

1. **Apresentar a ideia e as logos.** Símbolo da folha com talheres, nome EcoRest e a proposta “Menos desperdício. Mais sabor.”
2. **Entrar na conta demo.** Credenciais serão configuradas no servidor. Avisar que os dados iniciais são fictícios.
3. **Início.** Mostrar resumo de perdas, produtos cadastrados, alertas e valor em risco (ingredientes que vão vencer).
4. **Estoque.** Cadastrar uma banana: categoria Hortifruti, unidade kg, quantidade 5, custo R$ 8/kg, mínimo 1. Explicar os campos e a validade.
5. **Movimentações.** Registrar **entrada de 2 kg** de banana (saldo: 7 kg) e depois **consumo de 1 kg** (saldo: 6 kg). O consumo normal não entra em desperdício.
6. **Desperdício.** Registrar **2 kg de banana** perdidos pelo motivo “Vencimento”. Novo saldo: **4 kg**. O custo dessa perda é **R$ 16** (2 × R$ 8/kg).
7. **Relatórios.** Selecionar 7, 30 ou 90 dias. Mostrar total financeiro, ranking de alimentos, motivos e sugestões. Exportar CSV ou PDF.
8. **Histórico.** Abrir a tela Histórico (na versão Android, dentro de Perfil; no desktop, no menu). Destacar as três movimentações realizadas.
9. **Alertas.** Mostrar alimentos próximos do vencimento ou abaixo do estoque mínimo.
10. **Mesma conta em outro dispositivo.** Se a API já estiver online, entrar no desktop e no Android e atualizar para demonstrar sincronização. Se ainda não estiver implantada, **não afirmar** que foi testado em aparelhos diferentes.

## Respostas que a apresentadora deve saber

**Por que cadastrar o custo por unidade?** Para estimar o valor financeiro das perdas quando um alimento é descartado.

**Qual é a diferença entre consumo e desperdício?** Consumo é uma saída normal para preparar refeições. Desperdício é um descarte que gera perda e entra nos indicadores.

**Os relatórios são reais?** São calculados a partir dos registros do sistema; na conta de demonstração os dados são fictícios e identificados.

**Por que tem login?** Para relacionar o estoque à conta e permitir acesso aos mesmos dados de qualquer dispositivo autorizado.

**Como recuperar a senha?** O sistema cria um código aleatório de seis dígitos e o envia ao e-mail cadastrado, quando o serviço de e-mail estiver configurado. Ele expira em 10 minutos.

**Precisa de internet?** Sim. Os dados ficam no servidor e precisam de conexão. A PWA pode abrir a interface offline, mas não sincroniza nem permite operações de estoque sem internet.

**O desktop instala um EXE?** Não. É uma **PWA**, instalável pelo próprio navegador (Edge/Chrome). No Android há projeto para gerar APK separado.

## Checklist de qualidade antes de entregar ao professor

- [x] Testes HTTP automatizados da API: conta, login, reset em modo teste, estoque e relatórios CSV
- [x] Logos oficializadas nos assets do Android e da PWA
- [x] Interface PWA responsiva implementada no código
- [x] Configuração Docker e Nginx preparada sem alterar outras aplicações
- [ ] Instalar dependências do Expo e conferir compilação TypeScript
- [ ] Testar visualmente o fluxo no Android real/emulador
- [ ] Configurar o endereço HTTPS real do backend
- [ ] Testar recuperação de senha com e-mail Resend real
- [ ] Testar instalação da PWA em navegador desktop via HTTPS
- [ ] Compilar e instalar o APK de apresentação

**Demonstração responsável:** não apresente as etapas não testadas como concluídas. Se faltar tempo, use a versão web local para explicar o fluxo e mostre o código do Android como parte do desenvolvimento.
