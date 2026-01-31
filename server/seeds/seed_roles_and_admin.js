/**
 * Knex seed: insert roles, categories and products
 * Note: seeds do NOT create any users or admin accounts. Create users via the app or manually and promote as needed.
 */
exports.seed = async function (knex) {
  // Clear tables that will receive data (do not touch users)
  await knex('role_permissions').del().catch(() => {});
  await knex('permissions').del().catch(() => {});
  await knex('roles').del().catch(() => {});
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

  // Insert sample categories
  const categories = [
    { name: 'Default', slug: 'default' },
    { name: 'Electronics', slug: 'electronics' },
    { name: 'Home', slug: 'home' },
    { name: 'Books', slug: 'books' }
  ];
  const insertedCategories = [];
  for (const c of categories) {
    const [cid] = await knex('categories').insert(c);
    insertedCategories.push({ id: cid, ...c });
  }

  // Insert a larger set of sample products across categories
  const sampleProducts = [
    { sku: 'SKU-001', name: 'Basic Widget', description: 'A basic widget', price: 9.99, qty: 100, category_slug: 'default' },
    { sku: 'SKU-002', name: 'Advanced Widget', description: 'An advanced widget', price: 29.99, qty: 50, category_slug: 'default' },
    { sku: 'ELEC-001', name: 'Smartphone', description: 'A sample smartphone', price: 199.99, qty: 25, category_slug: 'electronics' },
    { sku: 'ELEC-002', name: 'Headphones', description: 'Noise-cancelling', price: 79.99, qty: 75, category_slug: 'electronics' },
    { sku: 'HOME-001', name: 'Coffee Maker', description: 'Brew at home', price: 49.99, qty: 40, category_slug: 'home' },
    { sku: 'HOME-002', name: 'Vacuum', description: 'Compact vacuum', price: 89.99, qty: 30, category_slug: 'home' },
    { sku: 'BOOK-001', name: 'Learn SQL', description: 'A beginner SQL book', price: 24.99, qty: 120, category_slug: 'books' },
    { sku: 'BOOK-002', name: 'Node.js Guide', description: 'Practical Node.js', price: 34.99, qty: 80, category_slug: 'books' }
  ];

  const slugToId = Object.fromEntries(insertedCategories.map(c => [c.slug, c.id]));
  const productsToInsert = sampleProducts.map(p => ({
    sku: p.sku,
    name: p.name,
    description: p.description,
    price: p.price,
    qty: p.qty,
    category_id: slugToId[p.category_slug]
  }));

  await knex('products').insert(productsToInsert);

  console.log('Seed complete: roles, categories, products (no users)');
};