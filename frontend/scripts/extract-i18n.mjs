#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const frontend = path.resolve(process.cwd());
const sourcePath = path.join(frontend, 'src/i18n.ts');

const sourceText = fs.readFileSync(sourcePath, 'utf8');
const sourceFile = ts.createSourceFile(sourcePath, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

function propertyName(property) {
  if (!property.name) return null;
  if (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name) || ts.isNumericLiteral(property.name)) {
    return property.name.text;
  }
  return null;
}

let resourcesNode = null;
function findResources(node) {
  if (ts.isPropertyAssignment(node) && propertyName(node) === 'resources' && ts.isObjectLiteralExpression(node.initializer)) {
    if (!resourcesNode) resourcesNode = node.initializer;
  }
  ts.forEachChild(node, findResources);
}
findResources(sourceFile);

function readLocaleFiles(locale) {
  const localeDir = path.join(frontend, 'src/locales', locale);
  if (!fs.existsSync(localeDir)) return null;
  const namespaces = {};
  for (const file of fs.readdirSync(localeDir).filter((name) => name.endsWith('.json')).sort()) {
    const name = path.basename(file, '.json');
    namespaces[name] = JSON.parse(fs.readFileSync(path.join(localeDir, file), 'utf8'));
  }
  return namespaces;
}

function localeNode(locale) {
  const property = resourcesNode.properties.find((item) => ts.isPropertyAssignment(item) && propertyName(item) === locale);
  if (!property || !ts.isObjectLiteralExpression(property.initializer)) throw new Error(`Missing locale ${locale}`);
  const translation = property.initializer.properties.find((item) => ts.isPropertyAssignment(item) && propertyName(item) === 'translation');
  if (!translation || !ts.isObjectLiteralExpression(translation.initializer)) throw new Error(`Missing ${locale} translation`);
  return translation.initializer;
}

function textValue(initializer) {
  if (ts.isStringLiteral(initializer) || ts.isNoSubstitutionTemplateLiteral(initializer)) return initializer.text;
  throw new Error('Translation values must be static strings or object literals');
}

function objectValue(node) {
  if (!ts.isObjectLiteralExpression(node)) throw new Error('Translation namespaces must be object literals');
  const value = {};
  for (const property of node.properties) {
    if (!ts.isPropertyAssignment(property)) throw new Error('Translation namespace contains a non-property entry');
    const name = propertyName(property);
    if (!name) throw new Error('Unsupported computed translation key');
    if (Object.prototype.hasOwnProperty.call(value, name)) throw new Error(`Duplicate translation key ${name}`);
    value[name] = ts.isObjectLiteralExpression(property.initializer)
      ? objectValue(property.initializer)
      : textValue(property.initializer);
  }
  return value;
}

const replacements = [
  [/¿/g, ''], [/¡/g, ''],
  [/esta\s+función/gi, 'este recurso'], [/Esta\s+función/gi, 'Este recurso'],
  [/deshabilitado/gi, 'desativado'], [/deshabilitada/gi, 'desativada'], [/deshabilitar/gi, 'desativar'],
  [/habilitad[oa]/gi, 'ativad$1'], [/habilitar/gi, 'ativar'],
  [/Configuración/gi, 'Configuração'], [/configuración/gi, 'configuração'],
  [/Misiones/gi, 'Missões'], [/misiones/gi, 'missões'], [/Misión/gi, 'Missão'], [/misión/gi, 'missão'],
  [/Quests/gi, 'Missões'], [/quest/gi, 'missão'],
  [/Criatura/gi, 'Criatura'], [/criatura/gi, 'criatura'], [/Criaturas/gi, 'Criaturas'], [/criaturas/gi, 'criaturas'],
  [/Personajes/gi, 'Personagens'], [/personajes/gi, 'personagens'], [/Personaje/gi, 'Personagem'], [/personaje/gi, 'personagem'],
  [/Usuarios/gi, 'Usuários'], [/usuarios/gi, 'usuários'], [/Usuario/gi, 'Usuário'], [/usuario/gi, 'usuário'],
  [/Información/gi, 'Informação'], [/información/gi, 'informação'], [/informaciones/gi, 'informações'],
  [/Sincronización/gi, 'Sincronização'], [/sincronización/gi, 'sincronização'],
  [/Acción/gi, 'Ação'], [/acción/gi, 'ação'], [/Acciones/gi, 'Ações'], [/acciones/gi, 'ações'],
  [/Sesión/gi, 'Sessão'], [/sesión/gi, 'sessão'],
  [/Notificaciones/gi, 'Notificações'], [/notificaciones/gi, 'notificações'],
  [/Notificación/gi, 'Notificação'], [/notificación/gi, 'notificação'],
  [/Configuraciones/gi, 'Configurações'], [/configuraciones/gi, 'configurações'],
  [/Cuenta/gi, 'Conta'], [/cuenta/gi, 'conta'], [/Cuentas/gi, 'Contas'], [/cuentas/gi, 'contas'],
  [/Contraseña/gi, 'Senha'], [/contraseña/gi, 'senha'], [/Contraseñas/gi, 'Senhas'], [/contraseñas/gi, 'senhas'],
  [/Buscar/gi, 'Buscar'], [/búsqueda/gi, 'busca'], [/buscar/gi, 'buscar'],
  [/Cargando/gi, 'Carregando'], [/cargando/gi, 'carregando'],
  [/Actualizad/gi, 'Atualizad'], [/actualizad/gi, 'atualizad'], [/Actualizar/gi, 'Atualizar'], [/actualizar/gi, 'atualizar'],
  [/Disponible/gi, 'Disponível'], [/disponible/gi, 'disponível'], [/Disponibles/gi, 'Disponíveis'], [/disponibles/gi, 'disponíveis'],
  [/Intentar/gi, 'Tentar'], [/intentar/gi, 'tentar'],
  [/Error/gi, 'Erro'], [/error/gi, 'erro'],
  [/Vacante/gi, 'Vaga'], [/vacante/gi, 'vaga'],
  [/Liderazgo/gi, 'Liderança'], [/liderazgo/gi, 'liderança'],
  [/Guild/gi, 'Guild'], [/Guilds/gi, 'Guilds'],
  [/Rifas/gi, 'Sorteios'], [/rifas/gi, 'sorteios'], [/Rifa/gi, 'Sorteio'], [/rifa/gi, 'sorteio'],
  [/Eventos/gi, 'Eventos'], [/eventos/gi, 'eventos'],
  [/Cacerías/gi, 'Caçadas'], [/cacerías/gi, 'caçadas'], [/Cacería/gi, 'Caçada'], [/cacería/gi, 'caçada'],
  [/Activo/gi, 'Ativo'], [/activo/gi, 'ativo'], [/Activos/gi, 'Ativos'], [/activos/gi, 'ativos'],
  [/Inactivo/gi, 'Inativo'], [/inactivo/gi, 'inativo'],
  [/Guardando/gi, 'Salvando'], [/guardando/gi, 'salvando'], [/Guardado/gi, 'Salvo'], [/guardado/gi, 'salvo'],
  [/Guardad/gi, 'Salvad'], [/guardad/gi, 'salvad'], [/Guardar/gi, 'Salvar'], [/guardar/gi, 'salvar'],
  [/Eliminar/gi, 'Excluir'], [/eliminar/gi, 'excluir'], [/Eliminad/gi, 'Excluí'], [/eliminad/gi, 'excluí'],
  [/Añadir/gi, 'Adicionar'], [/añadir/gi, 'adicionar'], [/Agregar/gi, 'Adicionar'], [/agregar/gi, 'adicionar'],
  [/Selecciona/gi, 'Selecione'], [/selecciona/gi, 'selecione'], [/Seleccionar/gi, 'Selecionar'], [/seleccionar/gi, 'selecionar'],
  [/Mostrar/gi, 'Mostrar'], [/Ocultar/gi, 'Ocultar'],
  [/Tareas/gi, 'Tarefas'], [/tareas/gi, 'tarefas'], [/Tarea/gi, 'Tarefa'], [/tarea/gi, 'tarefa'],
  [/Aún/gi, 'Ainda'], [/aún/gi, 'ainda'], [/No hay/gi, 'Não há'], [/no hay/gi, 'não há'],
  [/Sí/gi, 'Sim'], [/sí/gi, 'sim'], [/No disponible/gi, 'Não disponível'], [/no disponible/gi, 'não disponível'],
];

function esToPt(value) {
  const placeholders = [];
  let result = value.replace(/{{[^}]+}}/g, (placeholder) => {
    const token = `__TIBIAHUB_PLACEHOLDER_${placeholders.length}__`;
    placeholders.push([token, placeholder]);
    return token;
  });
  for (const [pattern, replacement] of replacements) result = result.replace(pattern, replacement);
  for (const [token, placeholder] of placeholders) result = result.replace(token, placeholder);
  return result;
}

function writeLocale(locale, namespaces) {
  const localeDir = path.join(frontend, 'src/locales', locale);
  fs.mkdirSync(localeDir, { recursive: true });
  for (const file of fs.readdirSync(localeDir)) {
    if (file.endsWith('.json')) fs.rmSync(path.join(localeDir, file));
  }
  for (const [name, value] of Object.entries(namespaces)) {
    fs.writeFileSync(path.join(localeDir, `${name}.json`), `${JSON.stringify(value, null, 2)}\n`);
  }
}

const en = readLocaleFiles('en');
const es = readLocaleFiles('es');
if (!en || !es) throw new Error('Could not find inline or extracted i18n resources');

function ptNamespaces() {
  const pt = {};
  for (const [name, value] of Object.entries(es)) {
    pt[name] = {};
  }
  function transform(value) {
    if (typeof value === 'string') return esToPt(value);
    const next = {};
    for (const [key, child] of Object.entries(value)) next[key] = transform(child);
    return next;
  }
  for (const [name, value] of Object.entries(es)) pt[name] = transform(value);
  return pt;
}

writeLocale('en', en);
writeLocale('es', es);
writeLocale('pt-BR', ptNamespaces());

console.log(`Extracted ${Object.keys(en).length} feature namespaces for EN, ES and PT-BR`);
