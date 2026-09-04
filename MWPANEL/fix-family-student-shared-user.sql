-- Fix script for family sharing user with student
-- Date: 2025-11-06
-- Problem: Family primaryContact and student share the same user ID
-- Solution: Create new user for family, keep student with original user

-- Current situation:
-- User ID: 1b985063-c6b8-4adf-9c4e-52af30e59acb
-- Email: estironemocional@gmail.com
-- Role: student (WRONG - this is being used as family contact)
-- Student: Khaleesi Balakrishnan Armendariz (9 years old)

BEGIN;

-- Step 1: Create new user for family contact
INSERT INTO users (id, email, "passwordHash", role, "isActive", "createdAt", "updatedAt")
VALUES (
  gen_random_uuid(),
  'familia.khaleesi@mundoworld.school', -- Temporary email for family
  '$2b$10$pvH0ZI.sWAIenh0ZBBuLuu/LYP.5vI.nwoBcNdx2dw8fvoYWwLPKq', -- Same password temporarily
  'family', -- Correct role
  true,
  NOW(),
  NOW()
)
RETURNING id;

-- Store the new user ID in a variable
DO $$
DECLARE
  new_user_id uuid;
  new_profile_id uuid;
BEGIN
  -- Get the new user ID
  SELECT id INTO new_user_id FROM users WHERE email = 'familia.khaleesi@mundoworld.school';

  -- Step 2: Create new user profile for family contact
  INSERT INTO user_profiles (id, "userId", "firstName", "lastName", "dateOfBirth", "documentNumber", phone, address, education, "createdAt", "updatedAt")
  VALUES (
    gen_random_uuid(),
    new_user_id,
    'Padre/Madre', -- Placeholder - needs to be updated by admin
    'de Khaleesi', -- Placeholder - needs to be updated by admin
    NULL, -- Will be filled by admin
    NULL, -- Will be filled by admin
    '623048283', -- Copy phone from student record
    NULL,
    NULL,
    NOW(),
    NOW()
  )
  RETURNING id INTO new_profile_id;

  -- Step 3: Update family to use new user as primary contact
  UPDATE families
  SET "primaryContactId" = new_user_id,
      "updatedAt" = NOW()
  WHERE id = '8d102a7d-7182-4075-b7b4-7934f19dab5e';

  RAISE NOTICE 'Family updated successfully. New user ID: %', new_user_id;
  RAISE NOTICE 'New profile ID: %', new_profile_id;
END $$;

-- Verification query
SELECT
  'After Fix' as status,
  f.id as family_id,
  f."primaryContactId" as family_user_id,
  u_fam.email as family_email,
  u_fam.role as family_role,
  s.id as student_id,
  s."userId" as student_user_id,
  u_stu.email as student_email,
  u_stu.role as student_role
FROM families f
JOIN users u_fam ON f."primaryContactId" = u_fam.id
JOIN family_students fs ON f.id = fs."familyId"
JOIN students s ON fs."studentId" = s.id
JOIN users u_stu ON s."userId" = u_stu.id
WHERE f.id = '8d102a7d-7182-4075-b7b4-7934f19dab5e';

COMMIT;

-- IMPORTANT NOTE FOR ADMIN:
-- After running this script, please update the family contact information:
-- 1. Go to Admin Panel -> Families
-- 2. Edit the family "Padre/Madre de Khaleesi"
-- 3. Update:
--    - Nombre y apellidos reales del padre/madre
--    - Email real (actualmente: familia.khaleesi@mundoworld.school)
--    - Fecha de nacimiento del padre/madre
--    - DNI del padre/madre
--    - Contraseña (actualmente usa la misma del estudiante)
