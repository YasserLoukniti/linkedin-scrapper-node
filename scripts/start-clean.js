#!/usr/bin/env node

/**
 * Script de démarrage propre pour l'API LinkedIn Scraper simplifiée
 * Démarre uniquement avec les fonctionnalités essentielles
 */

const { spawn } = require('child_process');
const path = require('path');

console.log('🚀 Démarrage de l\'API LinkedIn Scraper simplifiée...\n');

// Configuration pour le développement
process.env.NODE_ENV = 'development';
process.env.DISABLE_RATE_LIMITING = 'true';
process.env.LOG_LEVEL = 'info';

console.log('📋 Configuration:');
console.log(`   - Port: ${process.env.PORT || 3100}`);
console.log(`   - Rate limiting: ${process.env.DISABLE_RATE_LIMITING === 'true' ? 'DÉSACTIVÉ' : 'ACTIVÉ'}`);
console.log(`   - Mode: ${process.env.NODE_ENV}`);
console.log('');

// Démarrer le serveur avec ts-node-dev pour un rechargement rapide
const serverProcess = spawn('npx', [
  'ts-node-dev',
  '--respawn',
  '--transpile-only', // Plus rapide, ignore les erreurs de type
  '--no-notify',
  '--ignore-watch', 'node_modules',
  '--ignore-watch', 'dist',
  '--ignore-watch', 'logs',
  'src/api/server.ts'
], {
  stdio: 'inherit',
  cwd: path.resolve(__dirname, '..'),
  shell: true
});

// Gestion gracieuse de l'arrêt
process.on('SIGINT', () => {
  console.log('\n📡 Arrêt du serveur...');
  serverProcess.kill('SIGINT');
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n📡 Arrêt du serveur...');
  serverProcess.kill('SIGTERM');
  process.exit(0);
});

serverProcess.on('exit', (code) => {
  if (code !== 0) {
    console.error(`❌ Le serveur s'est arrêté avec le code: ${code}`);
    process.exit(code);
  }
});

serverProcess.on('error', (error) => {
  console.error('❌ Erreur lors du démarrage:', error.message);
  process.exit(1);
});