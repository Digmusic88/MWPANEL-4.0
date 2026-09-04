/**
 * User Migration Script for TypeQuest Integration
 * 
 * This script ensures all MW Panel users have corresponding TypeQuest profiles
 * and maintains synchronization between the two systems.
 */

const { DataSource } = require('typeorm');
const { TypeQuestProfile } = require('../modules/typequest/entities/typequest-profile.entity');
const { User } = require('../modules/users/entities/user.entity');

// Database configuration
const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST || 'postgres',
  port: parseInt(process.env.DB_PORT) || 5432,
  username: process.env.DB_USER || 'mwpanel',
  password: process.env.DB_PASSWORD || 'mwpanel123',
  database: process.env.DB_NAME || 'mwpanel',
  entities: [User, TypeQuestProfile],
  synchronize: false,
});

/**
 * Determines age group based on user role and profile data
 */
function determineAgeGroup(user) {
  const role = user.role;
  
  // Age group mapping based on educational context
  const ageGroups = {
    'student': 'explorer',  // 6-15 years typically
    'teacher': 'master',    // Adult professionals
    'admin': 'expert',      // System administrators
    'family': 'guardian'    // Parents/guardians
  };
  
  return ageGroups[role] || 'explorer';
}

/**
 * Creates default avatar configuration based on user data
 */
function createDefaultAvatar(user) {
  const baseAvatars = {
    'student': { base: 'child', hair: 'default', clothes: 'uniform', accessories: 'none' },
    'teacher': { base: 'adult', hair: 'professional', clothes: 'business', accessories: 'glasses' },
    'admin': { base: 'adult', hair: 'formal', clothes: 'suit', accessories: 'badge' },
    'family': { base: 'adult', hair: 'casual', clothes: 'casual', accessories: 'none' }
  };
  
  return baseAvatars[user.role] || baseAvatars['student'];
}

/**
 * Calculates initial coins based on user role
 */
function calculateInitialCoins(user) {
  const coinsByRole = {
    'student': 100,    // Students start with gaming coins
    'teacher': 500,    // Teachers get more for demo purposes
    'admin': 1000,     // Admins get the most
    'family': 200      // Families get moderate amount
  };
  
  return coinsByRole[user.role] || 100;
}

/**
 * Main migration function
 */
async function migrateUsers() {
  try {
    console.log('🚀 Starting TypeQuest User Migration...');
    
    // Initialize database connection
    await AppDataSource.initialize();
    console.log('✅ Database connection established');
    
    // Get all active users
    const userRepository = AppDataSource.getRepository(User);
    const profileRepository = AppDataSource.getRepository(TypeQuestProfile);
    
    const allUsers = await userRepository.find({
      where: { isActive: true },
      relations: ['profile']
    });
    
    console.log(`📊 Found ${allUsers.length} active users`);
    
    // Check existing profiles
    const existingProfiles = await profileRepository.find();
    const existingUserIds = new Set(existingProfiles.map(p => p.userId));
    
    console.log(`📊 Found ${existingProfiles.length} existing TypeQuest profiles`);
    
    // Create profiles for users without them
    const usersNeedingProfiles = allUsers.filter(user => !existingUserIds.has(user.id));
    
    if (usersNeedingProfiles.length === 0) {
      console.log('✅ All users already have TypeQuest profiles!');
      return;
    }
    
    console.log(`🔧 Creating profiles for ${usersNeedingProfiles.length} users...`);
    
    const newProfiles = [];
    
    for (const user of usersNeedingProfiles) {
      const profile = profileRepository.create({
        userId: user.id,
        level: 1,
        xp: 0,
        totalTimePlayed: 0,
        accuracyAverage: 100.0,
        wpmAverage: 0.0,
        currentStreak: 0,
        coins: calculateInitialCoins(user),
        ageGroup: determineAgeGroup(user),
        preferredLanguage: 'es',
        avatarConfig: createDefaultAvatar(user),
        lastPlayedAt: null
      });
      
      newProfiles.push(profile);
      
      console.log(`  👤 Created profile for ${user.email} (${user.role}) - Age Group: ${profile.ageGroup}, Coins: ${profile.coins}`);
    }
    
    // Save all new profiles
    await profileRepository.save(newProfiles);
    
    console.log(`✅ Successfully created ${newProfiles.length} TypeQuest profiles`);
    
    // Verification: count all profiles again
    const finalCount = await profileRepository.count();
    const totalUsers = await userRepository.count({ where: { isActive: true } });
    
    console.log(`📊 Final Statistics:`);
    console.log(`   Total Active Users: ${totalUsers}`);
    console.log(`   TypeQuest Profiles: ${finalCount}`);
    console.log(`   Coverage: ${((finalCount / totalUsers) * 100).toFixed(1)}%`);
    
    if (finalCount === totalUsers) {
      console.log('🎉 MIGRATION COMPLETED SUCCESSFULLY! All users have TypeQuest profiles.');
    } else {
      console.log('⚠️  Migration completed but some users may still be missing profiles.');
    }
    
  } catch (error) {
    console.error('❌ Migration failed:', error);
    throw error;
  } finally {
    // Close database connection
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
      console.log('📡 Database connection closed');
    }
  }
}

/**
 * Synchronization check function
 */
async function checkSynchronization() {
  try {
    await AppDataSource.initialize();
    
    const userRepository = AppDataSource.getRepository(User);
    const profileRepository = AppDataSource.getRepository(TypeQuestProfile);
    
    // Count users and profiles
    const totalUsers = await userRepository.count({ where: { isActive: true } });
    const totalProfiles = await profileRepository.count();
    
    // Find users without profiles
    const usersWithoutProfiles = await userRepository
      .createQueryBuilder('user')
      .leftJoin('typequest_profiles', 'profile', 'profile.user_id = user.id')
      .where('user.isActive = :isActive', { isActive: true })
      .andWhere('profile.user_id IS NULL')
      .getMany();
    
    console.log('\n📊 TypeQuest Integration Status:');
    console.log(`   Active Users: ${totalUsers}`);
    console.log(`   TypeQuest Profiles: ${totalProfiles}`);
    console.log(`   Users without profiles: ${usersWithoutProfiles.length}`);
    console.log(`   Synchronization: ${usersWithoutProfiles.length === 0 ? '✅ COMPLETE' : '⚠️ INCOMPLETE'}`);
    
    if (usersWithoutProfiles.length > 0) {
      console.log('\n👥 Users missing TypeQuest profiles:');
      usersWithoutProfiles.forEach(user => {
        console.log(`   - ${user.email} (${user.role})`);
      });
    }
    
    return {
      totalUsers,
      totalProfiles,
      missingProfiles: usersWithoutProfiles.length,
      isComplete: usersWithoutProfiles.length === 0
    };
    
  } finally {
    if (AppDataSource.isInitialized) {
      await AppDataSource.destroy();
    }
  }
}

// CLI interface
if (require.main === module) {
  const command = process.argv[2];
  
  switch (command) {
    case 'migrate':
      migrateUsers().catch(console.error);
      break;
    case 'check':
      checkSynchronization().catch(console.error);
      break;
    default:
      console.log('Usage:');
      console.log('  node user-migration-typequest.js migrate  # Run migration');
      console.log('  node user-migration-typequest.js check    # Check sync status');
  }
}

module.exports = {
  migrateUsers,
  checkSynchronization,
  determineAgeGroup,
  createDefaultAvatar,
  calculateInitialCoins
};