const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
require('dotenv').config();

async function seedUsers() {
  let connection;
  
  try {
    // Koneksi ke database
    connection = await mysql.createConnection({
      host: process.env.DB_HOST,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      port: process.env.DB_PORT
    });

    console.log('✓ Connected to database');

    // Hash passwords
    const adminPassword = await bcrypt.hash('admin123', 10);
    const employeePassword = await bcrypt.hash('employee123', 10);

    console.log('✓ Password hashed');

    // Delete existing users (optional)
    await connection.query('DELETE FROM users WHERE employee_id IN ("ADM001", "EMP001")');
    await connection.query('DELETE FROM employees WHERE employee_id IN ("ADM001", "EMP001")');
    
    console.log('✓ Deleted old data');

    // Insert admin user
    await connection.query(
      'INSERT INTO users (employee_id, email, password, role) VALUES (?, ?, ?, ?)',
      ['ADM001', 'admin@osakimedical.com', adminPassword, 'admin']
    );

    const [adminUser] = await connection.query(
      'SELECT id FROM users WHERE employee_id = ?',
      ['ADM001']
    );

    await connection.query(
      `INSERT INTO employees 
       (user_id, employee_id, full_name, nik, birth_date, gender, phone, address, 
        position, department, join_date, employment_status, salary) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        adminUser[0].id,
        'ADM001',
        'Admin Osaki',
        '1234567890123456',
        '1990-01-01',
        'Laki-laki',
        '081234567890',
        'Jakarta',
        'System Administrator',
        'IT',
        '2020-01-01',
        'Permanent',
        15000000
      ]
    );

    console.log('✓ Admin user created');

    // Insert employee user
    await connection.query(
      'INSERT INTO users (employee_id, email, password, role) VALUES (?, ?, ?, ?)',
      ['EMP001', 'employee@osakimedical.com', employeePassword, 'employee']
    );

    const [empUser] = await connection.query(
      'SELECT id FROM users WHERE employee_id = ?',
      ['EMP001']
    );

    await connection.query(
      `INSERT INTO employees 
       (user_id, employee_id, full_name, nik, birth_date, gender, phone, address, 
        position, department, join_date, employment_status, salary) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        empUser[0].id,
        'EMP001',
        'John Doe',
        '1234567890123457',
        '1995-05-15',
        'Laki-laki',
        '081234567891',
        'Jakarta',
        'Software Developer',
        'IT',
        '2022-03-01',
        'Permanent',
        12000000
      ]
    );

    console.log('✓ Employee user created');

    // Verify
    const [users] = await connection.query(
      'SELECT employee_id, email, role FROM users WHERE employee_id IN ("ADM001", "EMP001")'
    );

    console.log('\n✅ SUCCESS! Users created:');
    console.log(users);
    console.log('\nCredentials:');
    console.log('Admin    : admin@osakimedical.com / admin123');
    console.log('Employee : employee@osakimedical.com / employee123');

  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    if (connection) {
      await connection.end();
    }
  }
}

// Run
seedUsers();