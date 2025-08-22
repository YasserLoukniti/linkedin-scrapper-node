// Script pour vérifier que MongoDB et Redis sont accessibles avant de démarrer
const { execSync } = require('child_process');

const services = {
  mongodb: {
    command: 'mongosh --eval "db.adminCommand(\'ping\')" --quiet',
    name: 'MongoDB',
    required: true
  },
  redis: {
    command: 'redis-cli ping',
    name: 'Redis',  
    required: true
  }
};

console.log('🔍 Vérification des services requis...\n');

let allServicesReady = true;

for (const [key, service] of Object.entries(services)) {
  try {
    console.log(`Vérification de ${service.name}...`);
    
    const result = execSync(service.command, { 
      stdio: 'pipe',
      timeout: 5000,
      encoding: 'utf8'
    });
    
    if (key === 'mongodb' && !result.includes('ok')) {
      throw new Error('MongoDB ping failed');
    }
    
    if (key === 'redis' && !result.trim().includes('PONG')) {
      throw new Error('Redis ping failed');
    }
    
    console.log(`✅ ${service.name} est accessible`);
    
  } catch (error) {
    console.log(`❌ ${service.name} n'est pas accessible`);
    
    if (service.required) {
      allServicesReady = false;
      console.log(`   Erreur: ${error.message}`);
      
      if (key === 'mongodb') {
        console.log('   💡 Démarrer MongoDB: mongod --dbpath /path/to/db');
        console.log('   💡 Ou avec brew: brew services start mongodb-community');
        console.log('   💡 Ou avec Docker: docker run -d -p 27017:27017 mongo:7');
      }
      
      if (key === 'redis') {
        console.log('   💡 Démarrer Redis: redis-server');
        console.log('   💡 Ou avec brew: brew services start redis');
        console.log('   💡 Ou avec Docker: docker run -d -p 6379:6379 redis:7-alpine');
      }
    }
  }
  console.log('');
}

if (allServicesReady) {
  console.log('🎉 Tous les services requis sont prêts!');
  console.log('🚀 Démarrage de l\'application...\n');
  process.exit(0);
} else {
  console.log('⚠️  Certains services requis ne sont pas disponibles.');
  console.log('📋 Veuillez démarrer les services manquants avant de continuer.\n');
  console.log('🐳 Alternative: Utiliser Docker Compose');
  console.log('   docker-compose up -d mongo redis');
  console.log('   npm run dev');
  process.exit(1);
}