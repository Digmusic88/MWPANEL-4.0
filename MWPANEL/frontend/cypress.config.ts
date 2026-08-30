import { defineConfig } from 'cypress';

export default defineConfig({
  e2e: {
    baseUrl: process.env.CYPRESS_BASE_URL || 'http://localhost:5173',
    viewportWidth: 1280,
    viewportHeight: 720,
    video: true,
    screenshotOnRunFailure: true,
    chromeWebSecurity: false,
    defaultCommandTimeout: 10000,
    requestTimeout: 10000,
    responseTimeout: 10000,
    
    setupNodeEvents(on, config) {
      // Implement node event listeners here
      
      // Environment variables
      config.env = {
        ...config.env,
        API_URL: process.env.VITE_API_URL || 'http://localhost:3000/api',
        ADMIN_EMAIL: process.env.E2E_ADMIN_EMAIL,
        ADMIN_PASSWORD: process.env.E2E_ADMIN_PASSWORD,
        TEACHER_EMAIL: process.env.E2E_TEACHER_EMAIL,
        TEACHER_PASSWORD: process.env.E2E_TEACHER_PASSWORD,
        STUDENT_EMAIL: process.env.E2E_STUDENT_EMAIL,
        STUDENT_PASSWORD: process.env.E2E_STUDENT_PASSWORD,
        FAMILY_EMAIL: process.env.E2E_FAMILY_EMAIL,
        FAMILY_PASSWORD: process.env.E2E_FAMILY_PASSWORD,
      };
      
      return config;
    },
    
    // Retry configuration for flaky tests
    retries: {
      runMode: 2,
      openMode: 0,
    },
    
    // Exclude test files
    excludeSpecPattern: [
      '*.hot-update.js',
      '**/__tests__/**',
      '**/__mocks__/**',
    ],
    
    // Test isolation
    testIsolation: true,
  },
  
  component: {
    devServer: {
      framework: 'react',
      bundler: 'vite',
    },
    specPattern: 'src/**/*.cy.{js,jsx,ts,tsx}',
    supportFile: 'cypress/support/component.ts',
  },
});
