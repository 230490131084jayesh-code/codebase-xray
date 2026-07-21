export async function getUsers() {
  const res = await fetch('/api/users');
  return res.json();
}

export async function getUser(id) {
  const res = await fetch(`/api/users/${id}`);
  return res.json();
}

export async function getOrders() {
  // No matching backend route exists for this - should be flagged unmatched.
  const res = await fetch('/api/orders');
  return res.json();
}
