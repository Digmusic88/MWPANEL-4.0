CREATE OR REPLACE FUNCTION create_typequest_profile_trigger()
RETURNS TRIGGER AS $$
DECLARE
    user_age_group VARCHAR;
    user_coins INTEGER;
    user_avatar JSONB;
    student_educational_level VARCHAR;
    should_create_profile BOOLEAN := false;
BEGIN
    IF NEW."isActive" != true THEN
        RETURN NEW;
    END IF;

    CASE NEW.role
        WHEN 'admin' THEN 
            should_create_profile := true;
            user_age_group := 'expert';
            user_coins := 1000;
        WHEN 'teacher' THEN 
            should_create_profile := true;
            user_age_group := 'master';
            user_coins := 500;
        WHEN 'family' THEN 
            should_create_profile := true;
            user_age_group := 'guardian';
            user_coins := 200;
        WHEN 'student' THEN
            SELECT el.code INTO student_educational_level
            FROM students s
            JOIN educational_levels el ON s."educationalLevelId" = el.id
            WHERE s."userId" = NEW.id;
            
            IF student_educational_level IN ('PRIMARIA', 'SECUNDARIA') THEN
                should_create_profile := true;
                user_age_group := 'explorer';
                user_coins := 100;
            END IF;
        ELSE
            should_create_profile := false;
    END CASE;

    IF should_create_profile THEN
        user_avatar := '{"base": "default", "hair": "default", "clothes": "default", "accessories": "none"}';

        INSERT INTO typequest_profiles (
            user_id,
            level,
            xp,
            total_time_played,
            accuracy_average,
            wpm_average,
            current_streak,
            coins,
            age_group,
            preferred_language,
            avatar_config
        ) VALUES (
            NEW.id,
            1,
            0,
            0,
            100.00,
            0.00,
            0,
            user_coins,
            user_age_group,
            'es',
            user_avatar
        )
        ON CONFLICT (user_id) DO NOTHING;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;