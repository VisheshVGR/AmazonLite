const bcrypt = require('bcrypt');

/**
 * Knex seed: insert roles, an admin user, sample categories and products
 */
exports.seed = async function (knex) {
  // Clear tables that will receive data
  await knex('role_permissions').del().catch(() => {});
  await knex('permissions').del().catch(() => {});
  await knex('roles').del().catch(() => {});
  await knex('users').del().catch(() => {});
  await knex('categories').del().catch(() => {});
  await knex('products').del().catch(() => {});

  // Insert roles
  const [adminId] = await knex('roles').insert({ name: 'admin', description: 'Full access' });
  const [managerId] = await knex('roles').insert({ name: 'manager', description: 'Manage products and orders' });
  const [userId] = await knex('roles').insert({ name: 'user', description: 'Regular customer' });

  // Insert a sample permission (optional)
  await knex('permissions').insert([
    { name: 'manage_products', description: 'Create/Update/Delete products' },
    { name: 'manage_orders', description: 'View and update orders' }
  ]);

  // Create an admin user (password: 'adminpass' - change in production)
  const passwordHash = await bcrypt.hash('adminpass', 10);
  await knex('users').insert({
    username: 'admin',
    email: 'admin@example.com',
    password_hash: passwordHash,
    role_id: adminId
  });

  // Insert sample category and products
  const [catId] = await knex('categories').insert({ name: 'Default', slug: 'default' });

  await knex('products').insert([
    { sku: 'SKU-001', name: 'Sample Widget', description: 'A sample widget', price: 9.99, qty: 100, category_id: catId },
    { sku: 'SKU-002', name: 'Sample Gadget', description: 'A sample gadget', price: 19.99, qty: 50, category_id: catId }
  ]);

  console.log('Seed complete: roles, admin user, categories, products');
};