import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.resolve(process.cwd(), 'data'));
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'campus_connect.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export const DEFAULT_TENANT_ID = 'tenant_main';

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tenants (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      campus_name TEXT NOT NULL,
      primary_domain TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_users (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      email TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('super_admin', 'campus_admin', 'content_editor')),
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended')),
      created_at TEXT NOT NULL,
      UNIQUE(tenant_id, email),
      FOREIGN KEY(tenant_id) REFERENCES tenants(id)
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      email TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      last_active_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(tenant_id) REFERENCES tenants(id)
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      slug TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      icon TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      UNIQUE(tenant_id, slug),
      FOREIGN KEY(tenant_id) REFERENCES tenants(id)
    );

    CREATE TABLE IF NOT EXISTS starting_points (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      landmark TEXT NOT NULL,
      map_x REAL NOT NULL,
      map_y REAL NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      UNIQUE(tenant_id, code),
      FOREIGN KEY(tenant_id) REFERENCES tenants(id)
    );

    CREATE TABLE IF NOT EXISTS locations (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      slug TEXT NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      aliases TEXT NOT NULL DEFAULT '',
      category_slug TEXT NOT NULL,
      building TEXT NOT NULL,
      floor_room TEXT,
      short_summary TEXT NOT NULL,
      description TEXT,
      landmark_cues TEXT,
      opening_hours TEXT,
      contact_info TEXT,
      accessibility_verified INTEGER NOT NULL DEFAULT 0,
      accessibility_note TEXT,
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('published', 'draft', 'temporarily_restricted', 'inactive')),
      restriction_reason TEXT,
      data_owner TEXT NOT NULL,
      last_verified_at TEXT NOT NULL,
      is_featured INTEGER NOT NULL DEFAULT 0,
      map_x REAL NOT NULL DEFAULT 50,
      map_y REAL NOT NULL DEFAULT 50,
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      pending_changes_json TEXT,
      draft_version INTEGER,
      draft_updated_at TEXT,
      draft_updated_by TEXT,
      UNIQUE(tenant_id, slug),
      UNIQUE(tenant_id, code),
      FOREIGN KEY(tenant_id) REFERENCES tenants(id)
    );

    CREATE TABLE IF NOT EXISTS routes (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      location_id TEXT NOT NULL,
      start_point_code TEXT NOT NULL,
      estimated_minutes INTEGER NOT NULL,
      distance_meters INTEGER NOT NULL,
      steps_json TEXT NOT NULL,
      is_verified INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      UNIQUE(tenant_id, location_id, start_point_code),
      FOREIGN KEY(tenant_id) REFERENCES tenants(id),
      FOREIGN KEY(location_id) REFERENCES locations(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS issue_reports (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      destination_id TEXT,
      destination_name TEXT NOT NULL,
      issue_type TEXT NOT NULL CHECK(issue_type IN ('incorrect', 'missing', 'blocked')),
      details TEXT NOT NULL,
      reporter_email TEXT,
      status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted', 'under_review', 'resolved', 'rejected')),
      internal_note TEXT,
      reviewed_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(tenant_id) REFERENCES tenants(id)
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info' CHECK(severity IN ('info', 'warning')),
      valid_from TEXT NOT NULL,
      valid_until TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'published', 'expired')),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(tenant_id) REFERENCES tenants(id)
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      actor_email TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      entity_code TEXT,
      before_summary TEXT,
      after_summary TEXT,
      reason TEXT,
      result TEXT NOT NULL,
      correlation_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(tenant_id) REFERENCES tenants(id)
    );

    CREATE TABLE IF NOT EXISTS idempotency_keys (
      key TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      response_status INTEGER NOT NULL,
      response_body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS analytics_events (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      event_name TEXT NOT NULL,
      session_id TEXT NOT NULL,
      properties_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_locations_tenant_status ON locations(tenant_id, status);
    CREATE INDEX IF NOT EXISTS idx_locations_tenant_cat ON locations(tenant_id, category_slug);
    CREATE INDEX IF NOT EXISTS idx_routes_tenant_loc ON routes(tenant_id, location_id);
    CREATE INDEX IF NOT EXISTS idx_reports_tenant_status ON issue_reports(tenant_id, status);
    CREATE INDEX IF NOT EXISTS idx_audit_tenant_created ON audit_events(tenant_id, created_at DESC);
  `);

  let locationColumns = db.pragma('table_info(locations)') as Array<{ name: string }>;
  const locationMigrations: Array<[string, string]> = [
    ['pending_changes_json', 'TEXT'],
    ['draft_version', 'INTEGER'],
    ['draft_updated_at', 'TEXT'],
    ['draft_updated_by', 'TEXT'],
  ];
  for (const [columnName, columnType] of locationMigrations) {
    if (!locationColumns.some((column) => column.name === columnName)) {
      db.exec(`ALTER TABLE locations ADD COLUMN ${columnName} ${columnType}`);
      locationColumns = [...locationColumns, { name: columnName }];
    }
  }

  seedInitialData();
}

function seedInitialData(): void {
  const existingTenant = db.prepare('SELECT id FROM tenants WHERE id = ?').get(DEFAULT_TENANT_ID);
  if (existingTenant) return;

  const now = '2026-12-03T09:00:00Z';

  const seedTx = db.transaction(() => {
    db.prepare(`
      INSERT INTO tenants (id, slug, name, campus_name, primary_domain, status, created_at)
      VALUES (?, ?, ?, ?, ?, 'active', ?)
    `).run(DEFAULT_TENANT_ID, 'main-campus', 'Campus Connect', 'Main Campus', 'localhost', now);

    const insertCategory = db.prepare(`
      INSERT INTO categories (id, tenant_id, slug, name, description, icon, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertCategory.run('cat_dept', DEFAULT_TENANT_ID, 'departments', 'Departments', 'Faculty offices, HOD desks, and academic wings', 'apartment', 1);
    insertCategory.run('cat_labs', DEFAULT_TENANT_ID, 'labs', 'Labs & Workshops', 'Computing, engineering, and science laboratories', 'science', 2);
    insertCategory.run('cat_serv', DEFAULT_TENANT_ID, 'services', 'Student Services', 'Admissions, examinations, accounts, and health clinic', 'support_agent', 3);
    insertCategory.run('cat_fac', DEFAULT_TENANT_ID, 'facilities', 'Libraries & Halls', 'Reading halls, seminar rooms, and auditoriums', 'local_library', 4);

    const insertStart = db.prepare(`
      INSERT INTO starting_points (id, tenant_id, code, name, landmark, map_x, map_y, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertStart.run('sp_gate1', DEFAULT_TENANT_ID, 'GATE-01', 'Main Gate Security Post', 'West campus entrance adjacent to Visitor Kiosk', 10, 50, 1);
    insertStart.run('sp_plaza1', DEFAULT_TENANT_ID, 'PLAZA-01', 'Central Courtyard Flagpole', 'Roundabout plaza between Academic Blocks and Palm Avenue', 59, 48, 2);
    insertStart.run('sp_gate2', DEFAULT_TENANT_ID, 'GATE-02', 'North Hostel Walkway', 'Northern pedestrian gate near Residence Hall A', 58, 12, 3);

    const insertLoc = db.prepare(`
      INSERT INTO locations (
        id, tenant_id, slug, code, name, aliases, category_slug, building, floor_room,
        short_summary, description, landmark_cues, opening_hours, contact_info,
        accessibility_verified, accessibility_note, status, restriction_reason,
        data_owner, last_verified_at, is_featured, map_x, map_y, version, updated_at, updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);

    const seedLocations = [
      {
        id: 'loc_lib01',
        slug: 'central-library',
        code: 'LIB-01',
        name: 'Central Library — Main Reading Hall',
        aliases: 'library, reading room, study hall, books, digital archive, block a',
        category_slug: 'facilities',
        building: 'Academic Block A',
        floor_room: 'Ground & 1st Floor',
        short_summary: 'Reference desk, silent study bays, and digital archive terminals. Open Mon–Sat, 08:00–20:00.',
        description: 'Primary academic library housing the reference desk, quiet reading bays, periodical archives, and student computer terminals.',
        landmark_cues: 'Located directly north of the Central Courtyard Flagpole. Look for the sandstone colonnade and glass double doors facing the main plaza.',
        opening_hours: 'Mon–Sat, 08:00–20:00',
        contact_info: '+91 11 2659 7100',
        accessibility_verified: 1,
        accessibility_note: 'Step-free ramp entrance verified on West side; elevator connects Ground to 1st Floor.',
        status: 'published',
        restriction_reason: null,
        data_owner: 'Chief Librarian Office',
        last_verified_at: '2026-12-01',
        is_featured: 1,
        map_x: 29,
        map_y: 22,
      },
      {
        id: 'loc_admg02',
        slug: 'admissions-counter',
        code: 'ADM-G02',
        name: 'Admissions Counter',
        aliases: 'admission, enquiry, reception, id card, verification, registrar',
        category_slug: 'services',
        building: 'Admin Block',
        floor_room: 'Ground Floor, East Wing',
        short_summary: 'Visitor reception, document verification, and student ID card desk. Open Mon–Fri, 09:30–17:00.',
        description: 'Central student admissions, visitor enquiry reception, document attestation, and new student ID card issuance counter.',
        landmark_cues: 'First building directly ahead on entering through the Main Gate Security Post. Enter the central portico and turn right to Counter 2.',
        opening_hours: 'Mon–Fri, 09:30–17:00',
        contact_info: '+91 11 2659 7112',
        accessibility_verified: 1,
        accessibility_note: 'Step-free portico entry with wide automatic doors.',
        status: 'published',
        restriction_reason: null,
        data_owner: 'Office of Admissions',
        last_verified_at: '2026-12-02',
        is_featured: 1,
        map_x: 17,
        map_y: 49,
      },
      {
        id: 'loc_cs204',
        slug: 'computer-science-lab',
        code: 'CS-204',
        name: 'Computer Science Lab',
        aliases: 'cs lab, cse, computing, systems lab, networks lab, programming',
        category_slug: 'labs',
        building: 'Technology Wing',
        floor_room: '2nd Floor, Room 204',
        short_summary: 'Systems and networks teaching lab. Enter via North Stairwell or Central Elevator.',
        description: 'Undergraduate systems, operating systems, and computer networks teaching laboratory with 60 Linux workstations.',
        landmark_cues: 'In the Applied Sciences & Technology Wing south of the fountain plaza. Take the central elevator to Level 2; Room 204 is on the north corridor.',
        opening_hours: 'Mon–Fri, 08:30–18:30',
        contact_info: '+91 11 2659 7240',
        accessibility_verified: 1,
        accessibility_note: 'Elevator access available from main ground lobby to 2nd Floor.',
        status: 'published',
        restriction_reason: null,
        data_owner: 'Dept. of Computer Science',
        last_verified_at: '2026-11-28',
        is_featured: 1,
        map_x: 42,
        map_y: 72,
      },
      {
        id: 'loc_phy101',
        slug: 'department-of-physics',
        code: 'PHY-101',
        name: 'Department of Physics',
        aliases: 'physics, hod physics, optics lab, science block b, faculty cabins',
        category_slug: 'departments',
        building: 'Science Block B',
        floor_room: '1st Floor, Room 101',
        short_summary: 'Faculty cabins, department office, and undergraduate optics laboratory.',
        description: 'Department of Physics administrative office, faculty consultation rooms, and optics & photonics instruction laboratory.',
        landmark_cues: 'South-west quadrant across from the Admin Block, adjacent to the Applied Sciences quadrangle.',
        opening_hours: 'Mon–Fri, 09:00–17:30',
        contact_info: '+91 11 2659 7305',
        accessibility_verified: 0,
        accessibility_note: null,
        status: 'published',
        restriction_reason: null,
        data_owner: 'Dept. of Physics Office',
        last_verified_at: '2026-11-25',
        is_featured: 0,
        map_x: 28,
        map_y: 74,
      },
      {
        id: 'loc_med01',
        slug: 'campus-health-center',
        code: 'MED-01',
        name: 'Campus Health Center',
        aliases: 'clinic, doctor, medical, first aid, infirmary, health',
        category_slug: 'services',
        building: 'South Annex',
        floor_room: 'Ground Floor',
        short_summary: 'Primary medical consultation and first-aid clinic for students, visitors, and staff.',
        description: 'On-campus primary healthcare unit providing outpatient medical consultation, first-aid, and emergency stabilization.',
        landmark_cues: 'Located at the southern edge of the central lawn, beside the Campus Shop walkway.',
        opening_hours: 'Mon–Sat, 08:00–21:00 (24x7 First Aid On-Call)',
        contact_info: '+91 11 2659 7000',
        accessibility_verified: 1,
        accessibility_note: 'Ground-level ambulance bay and wheelchair-accessible entrance.',
        status: 'published',
        restriction_reason: null,
        data_owner: 'Campus Medical Officer',
        last_verified_at: '2026-12-01',
        is_featured: 0,
        map_x: 76,
        map_y: 83,
      },
      {
        id: 'loc_aud01',
        slug: 'main-auditorium',
        code: 'AUD-01',
        name: 'Main Auditorium',
        aliases: 'auditorium, convocation hall, cultural complex, theater, stage',
        category_slug: 'facilities',
        building: 'Cultural Complex',
        floor_room: 'Ground Floor',
        short_summary: 'Temporarily restricted for scheduled acoustic maintenance until 10 Dec 2026.',
        description: '800-seat main campus auditorium for convocations, symposia, and cultural assemblies.',
        landmark_cues: 'Just west of Palm Avenue, immediately north of Lecture Hall 20–31.',
        opening_hours: null,
        contact_info: null,
        accessibility_verified: 1,
        accessibility_note: 'Step-free foyer access via West Plaza doors.',
        status: 'temporarily_restricted',
        restriction_reason: 'Temporarily restricted for scheduled acoustic maintenance until 10 Dec 2026. Event enquiries redirected to Seminar Hall B (SEM-102).',
        data_owner: 'Estate & Events Office',
        last_verified_at: '2026-12-03',
        is_featured: 0,
        map_x: 42,
        map_y: 22,
      },
      {
        id: 'loc_ece302',
        slug: 'embedded-systems-lab',
        code: 'ECE-302',
        name: 'Embedded Systems & Robotics Lab',
        aliases: 'ece, electronics, robotics, iot lab, microcontroller',
        category_slug: 'labs',
        building: 'Technology Wing',
        floor_room: '3rd Floor, Room 302',
        short_summary: 'Electronics prototyping, PCB workbench, and embedded systems laboratory.',
        description: 'Specialized laboratory for microcontroller interfacing, signal processing, and robotics capstone projects.',
        landmark_cues: 'Directly above Computer Science Lab (CS-204) on the 3rd floor of the Technology Wing.',
        opening_hours: 'Mon–Fri, 09:00–18:00',
        contact_info: '+91 11 2659 7265',
        accessibility_verified: 1,
        accessibility_note: 'Accessible via Central Elevator to 3rd Floor.',
        status: 'published',
        restriction_reason: null,
        data_owner: 'Dept. of Electronics',
        last_verified_at: '2026-11-29',
        is_featured: 0,
        map_x: 44,
        map_y: 66,
      },
      {
        id: 'loc_exmg04',
        slug: 'examination-cell',
        code: 'EXM-G04',
        name: 'Examination & Transcript Cell',
        aliases: 'exam cell, marksheet, transcript, results, controller of examinations',
        category_slug: 'services',
        building: 'Admin Block',
        floor_room: 'Ground Floor, West Corridor',
        short_summary: 'Transcript requests, grade card collection, and examination schedule desk.',
        description: 'Handles semester examination registration, official transcripts, provisional degree certificates, and revaluation enquiries.',
        landmark_cues: 'Inside the Admin Block ground floor corridor, two doors past the Admissions Counter.',
        opening_hours: 'Mon–Fri, 10:00–16:30',
        contact_info: '+91 11 2659 7145',
        accessibility_verified: 1,
        accessibility_note: 'Ground floor flat corridor access.',
        status: 'published',
        restriction_reason: null,
        data_owner: 'Controller of Examinations',
        last_verified_at: '2026-12-01',
        is_featured: 0,
        map_x: 17,
        map_y: 58,
      },
      {
        id: 'loc_cs101',
        slug: 'department-of-computer-science',
        code: 'CS-101',
        name: 'Department of Computer Science & Engineering',
        aliases: 'cse department, hod cs, faculty offices, computer science office',
        category_slug: 'departments',
        building: 'Academic Block C',
        floor_room: '1st Floor, Suite 101',
        short_summary: 'CSE department office, head of department cabin, and faculty consultation wing.',
        description: 'Administrative suite and faculty offices for Computer Science & Engineering.',
        landmark_cues: 'East of Palm Avenue in Academic Blocks 13–14, facing the central east lawn.',
        opening_hours: 'Mon–Fri, 09:00–17:30',
        contact_info: '+91 11 2659 7210',
        accessibility_verified: 0,
        accessibility_note: null,
        status: 'published',
        restriction_reason: null,
        data_owner: 'Dept. of Computer Science',
        last_verified_at: '2026-11-30',
        is_featured: 0,
        map_x: 73,
        map_y: 66,
      },
      {
        id: 'loc_sem102',
        slug: 'seminar-hall-b',
        code: 'SEM-102',
        name: 'Seminar Hall B (Lecture Complex)',
        aliases: 'seminar hall, lecture hall 20, auditorium overflow, conference room',
        category_slug: 'facilities',
        building: 'Lecture Complex',
        floor_room: 'Ground Floor, Hall 20',
        short_summary: '180-seat tiered seminar hall used for guest lectures and department orientations.',
        description: 'Audio-visually equipped lecture and seminar hall adjacent to the central fountain courtyard.',
        landmark_cues: 'Between Main Auditorium and the fountain plaza, facing Palm Avenue.',
        opening_hours: 'Mon–Sat, 08:30–19:00',
        contact_info: null,
        accessibility_verified: 1,
        accessibility_note: 'Front-row accessible seating via south courtyard door.',
        status: 'published',
        restriction_reason: null,
        data_owner: 'Academic Scheduling Office',
        last_verified_at: '2026-12-02',
        is_featured: 0,
        map_x: 42,
        map_y: 36,
      },
      {
        id: 'loc_mech105',
        slug: 'mechanical-workshop',
        code: 'MECH-105',
        name: 'Mechanical Engineering Workshop',
        aliases: 'workshop, lathe, carpentry, fabrication lab, mechanical',
        category_slug: 'labs',
        building: 'East Engineering Annex',
        floor_room: 'Ground Floor, Bay 1',
        short_summary: 'Machining, welding, CAD/CAM prototyping, and materials testing bay.',
        description: 'Heavy engineering workshop bay. Safety shoes required inside workshop floor.',
        landmark_cues: 'Far eastern side of campus beyond the Gymnasium and Academic Blocks.',
        opening_hours: 'Mon–Fri, 09:00–17:00',
        contact_info: null,
        accessibility_verified: 0,
        accessibility_note: null,
        status: 'draft',
        restriction_reason: null,
        data_owner: 'Dept. of Mechanical Engineering',
        last_verified_at: '2026-11-20',
        is_featured: 0,
        map_x: 88,
        map_y: 62,
      },
      {
        id: 'loc_hum201',
        slug: 'department-of-humanities',
        code: 'HUM-201',
        name: 'Department of Humanities & Social Sciences',
        aliases: 'humanities, english, economics, sociology, arts department',
        category_slug: 'departments',
        building: 'Academic Block C',
        floor_room: '2nd Floor, Room 201',
        short_summary: 'Faculty offices and language seminar rooms for Humanities & Social Sciences.',
        description: 'Houses Economics, English Literature, and Policy Studies faculty desks.',
        landmark_cues: 'East side of Palm Avenue in Academic Blocks 13–14, second floor.',
        opening_hours: 'Mon–Fri, 09:30–17:00',
        contact_info: null,
        accessibility_verified: 0,
        accessibility_note: null,
        status: 'published',
        restriction_reason: null,
        data_owner: 'Dept. of Humanities',
        last_verified_at: '2026-11-27',
        is_featured: 0,
        map_x: 73,
        map_y: 66,
      },
    ];

    for (const loc of seedLocations) {
      insertLoc.run(
        loc.id, DEFAULT_TENANT_ID, loc.slug, loc.code, loc.name, loc.aliases,
        loc.category_slug, loc.building, loc.floor_room, loc.short_summary,
        loc.description, loc.landmark_cues, loc.opening_hours, loc.contact_info,
        loc.accessibility_verified, loc.accessibility_note, loc.status,
        loc.restriction_reason, loc.data_owner, loc.last_verified_at,
        loc.is_featured, loc.map_x, loc.map_y, now, 'system_seed'
      );
    }

    const insertRoute = db.prepare(`
      INSERT INTO routes (id, tenant_id, location_id, start_point_code, estimated_minutes, distance_meters, steps_json, is_verified, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    // Verified routes for Central Library (matching exact design HTML)
    insertRoute.run('rt_lib_g1', DEFAULT_TENANT_ID, 'loc_lib01', 'GATE-01', 4, 320, JSON.stringify([
      { instruction: 'Enter through the Main Gate Security Post and walk straight along Palm Avenue for 150 meters.', landmark: 'Pass the Visitor Information Kiosk and Admin Block on your left.' },
      { instruction: 'At the Central Courtyard Fountain, turn left onto the shaded sandstone walkway.', landmark: 'Lecture Complex remains to your right.' },
      { instruction: 'Arrive at Academic Block A. Enter the Central Library through the glass double doors.', landmark: 'Step-free ramp available on the West colonnade.' },
    ]), 1, now);

    insertRoute.run('rt_lib_p1', DEFAULT_TENANT_ID, 'loc_lib01', 'PLAZA-01', 2, 140, JSON.stringify([
      { instruction: 'Stand facing west at the Central Courtyard Flagpole and cross Palm Avenue.', landmark: 'Academic Block A is visible directly north-west.' },
      { instruction: 'Follow the shaded sandstone walkway past the circular fountain.', landmark: 'Look for the Central Library signage above the colonnade.' },
      { instruction: 'Enter the Central Library through the glass double doors.', landmark: 'Step-free ramp available on the West colonnade.' },
    ]), 1, now);

    insertRoute.run('rt_lib_g2', DEFAULT_TENANT_ID, 'loc_lib01', 'GATE-02', 5, 410, JSON.stringify([
      { instruction: 'Walk west from North Hostel Walkway across the Palm Avenue pedestrian crossing.', landmark: 'Pass Residence Hall A courtyard on your left.' },
      { instruction: 'Continue past the Cultural Complex and Main Auditorium terrace.', landmark: 'Follow the covered sandstone path.' },
      { instruction: 'Arrive at Academic Block A and enter Central Library on the Ground Floor.', landmark: 'Step-free ramp available on the West colonnade.' },
    ]), 1, now);

    // Routes for Admissions Counter
    insertRoute.run('rt_adm_g1', DEFAULT_TENANT_ID, 'loc_admg02', 'GATE-01', 1, 80, JSON.stringify([
      { instruction: 'Enter through the Main Gate Security Post and continue straight along the entry driveway.', landmark: 'Admin Block is the dark-teal main facade directly ahead.' },
      { instruction: 'Ascend the gentle ramp into the central portico and turn right into the East Wing.', landmark: 'Admissions Counter (ADM-G02) is the first glass-fronted desk.' },
    ]), 1, now);

    insertRoute.run('rt_adm_p1', DEFAULT_TENANT_ID, 'loc_admg02', 'PLAZA-01', 4, 290, JSON.stringify([
      { instruction: 'Walk west from Central Courtyard Flagpole past the fountain lawn.', landmark: 'Keep the Applied Sciences block on your left.' },
      { instruction: 'Cross the central lawn path to the Admin Block rear garden entrance.', landmark: 'Follow corridor signs toward Main Reception / ADM-G02.' },
    ]), 1, now);

    insertRoute.run('rt_adm_g2', DEFAULT_TENANT_ID, 'loc_admg02', 'GATE-02', 6, 480, JSON.stringify([
      { instruction: 'Walk south down Palm Avenue toward the Central Courtyard.', landmark: 'Pass the Auditorium and Lecture Complex on your right.' },
      { instruction: 'Turn right at the fountain plaza and follow the walkway past the Library lawn to Admin Block.', landmark: 'Enter East Wing Ground Floor.' },
    ]), 1, now);

    // Routes for Computer Science Lab
    insertRoute.run('rt_cs_g1', DEFAULT_TENANT_ID, 'loc_cs204', 'GATE-01', 4, 340, JSON.stringify([
      { instruction: 'Pass the Admin Block south wing and follow the southern pedestrian path eastward.', landmark: 'Science Block B sits to your right.' },
      { instruction: 'Enter the Applied Sciences & Technology Wing via the West Lobby.', landmark: 'Central Elevator and North Stairwell are opposite the main notice board.' },
      { instruction: 'Take the elevator or stairs to the 2nd Floor and turn left to Room CS-204.', landmark: 'Glass-walled Systems & Networks Lab.' },
    ]), 1, now);

    insertRoute.run('rt_cs_p1', DEFAULT_TENANT_ID, 'loc_cs204', 'PLAZA-01', 2, 180, JSON.stringify([
      { instruction: 'Cross Palm Avenue west to the fountain plaza and turn south.', landmark: 'Applied Sciences & Technology Wing is directly ahead.' },
      { instruction: 'Enter the North Lobby and take the Central Elevator to Level 2.', landmark: 'Room CS-204 is the second door on the left.' },
    ]), 1, now);

    insertRoute.run('rt_cs_g2', DEFAULT_TENANT_ID, 'loc_cs204', 'GATE-02', 5, 430, JSON.stringify([
      { instruction: 'Walk south along Palm Avenue past the Lecture Complex.', landmark: 'Keep the Plaza roundabout on your left.' },
      { instruction: 'Turn right after the fountain into the Technology Wing North Lobby.', landmark: 'Take the elevator to the 2nd Floor, Room 204.' },
    ]), 1, now);

    // Routes for remaining published destinations
    const standardDestinations: Array<{ id: string; code: string; building: string; landmark: string }> = [
      { id: 'loc_phy101', code: 'PHY-101', building: 'Science Block B', landmark: '1st Floor corridor above the West atrium.' },
      { id: 'loc_med01', code: 'MED-01', building: 'South Annex', landmark: 'Ground Floor entrance near the Campus Shop lawn.' },
      { id: 'loc_ece302', code: 'ECE-302', building: 'Technology Wing', landmark: '3rd Floor via Central Elevator.' },
      { id: 'loc_exmg04', code: 'EXM-G04', building: 'Admin Block', landmark: 'Ground Floor West Corridor, two doors past reception.' },
      { id: 'loc_cs101', code: 'CS-101', building: 'Academic Block C', landmark: '1st Floor Suite 101 facing the East Courtyard.' },
      { id: 'loc_sem102', code: 'SEM-102', building: 'Lecture Complex', landmark: 'Ground Floor Hall 20 facing Palm Avenue.' },
    ];

    for (const d of standardDestinations) {
      insertRoute.run(`rt_${d.id}_g1`, DEFAULT_TENANT_ID, d.id, 'GATE-01', 4, 310, JSON.stringify([
        { instruction: `From Main Gate Security Post, follow Palm Avenue toward ${d.building}.`, landmark: 'Follow directional campus signboards along the sandstone path.' },
        { instruction: `Enter ${d.building} and proceed to ${d.code}.`, landmark: d.landmark },
      ]), 1, now);

      insertRoute.run(`rt_${d.id}_p1`, DEFAULT_TENANT_ID, d.id, 'PLAZA-01', 2, 160, JSON.stringify([
        { instruction: `From Central Courtyard Flagpole, walk toward ${d.building}.`, landmark: 'Use the paved pedestrian plaza walkway.' },
        { instruction: `Enter ${d.building} main foyer to reach ${d.code}.`, landmark: d.landmark },
      ]), 1, now);

      insertRoute.run(`rt_${d.id}_g2`, DEFAULT_TENANT_ID, d.id, 'GATE-02', 5, 420, JSON.stringify([
        { instruction: `Head south from North Hostel Walkway along Palm Avenue.`, landmark: 'Cross at the Central Plaza pedestrian crossing.' },
        { instruction: `Follow signs to ${d.building} (${d.code}).`, landmark: d.landmark },
      ]), 1, now);
    }

    // Note: loc_hum201 intentionally has NO verified route yet to demonstrate the PRD's "Route unavailable" state gracefully!

    // Seed 3 pending issue reports matching Admin Dashboard
    const insertReport = db.prepare(`
      INSERT INTO issue_reports (id, tenant_id, destination_id, destination_name, issue_type, details, reporter_email, status, internal_note, reviewed_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertReport.run(
      'rep_01', DEFAULT_TENANT_ID, 'loc_lib01', 'Central Library (LIB-01)', 'hours' === 'hours' ? 'incorrect' : 'incorrect',
      'Saturday evening reading hall closing time was extended to 21:00 during end-semester exams.',
      'student.council@campus.edu.in', 'submitted', null, null, '2026-12-02T14:20:00Z', '2026-12-02T14:20:00Z'
    );
    insertReport.run(
      'rep_02', DEFAULT_TENANT_ID, 'loc_aud01', 'Main Auditorium (AUD-01)', 'blocked',
      'North colonnade ramp near Cultural Complex is cordoned off for scaffolding work.',
      null, 'submitted', null, null, '2026-12-02T16:45:00Z', '2026-12-02T16:45:00Z'
    );
    insertReport.run(
      'rep_03', DEFAULT_TENANT_ID, 'loc_phy101', 'Department of Physics (PHY-101)', 'blocked',
      'East staircase to Science Block B 1st Floor is closed for repainting; visitors must use West stairs.',
      'faculty.helpdesk@campus.edu.in', 'under_review', 'Checking with Estate Office on repainting completion date.', 'Campus Coordinator', '2026-12-03T08:10:00Z', '2026-12-03T08:30:00Z'
    );

    // Seed active published announcement (FR-ANN-001)
    db.prepare(`
      INSERT INTO announcements (id, tenant_id, title, message, severity, valid_from, valid_until, status, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'published', 'Campus Coordinator', ?)
    `).run(
      'ann_01', DEFAULT_TENANT_ID,
      'Main Auditorium acoustic maintenance',
      'Main Auditorium (AUD-01) is temporarily restricted through 10 Dec 2026. Scheduled orientations have moved to Seminar Hall B (SEM-102).',
      'warning', '2026-12-01', '2026-12-11', now
    );

    // Seed baseline audit events
    const insertAudit = db.prepare(`
      INSERT INTO audit_events (
        id, tenant_id, actor_id, actor_email, actor_role, action, entity_type, entity_id, entity_code,
        before_summary, after_summary, reason, result, correlation_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertAudit.run(
      'aud_01', DEFAULT_TENANT_ID, 'system', 'coordinator@campus.edu.in', 'campus_admin',
      'location.restrict', 'location', 'loc_aud01', 'AUD-01',
      'status: published', 'status: temporarily_restricted',
      'Acoustic maintenance scheduled until 10 Dec 2026', 'success', 'corr-seed-001', '2026-12-03T08:00:00Z'
    );
    insertAudit.run(
      'aud_02', DEFAULT_TENANT_ID, 'system', 'coordinator@campus.edu.in', 'campus_admin',
      'location.publish', 'location', 'loc_lib01', 'LIB-01',
      'status: draft', 'status: published (v1)',
      'Annual directory verification sign-off', 'success', 'corr-seed-002', '2026-12-01T11:30:00Z'
    );
  });

  seedTx();
}
