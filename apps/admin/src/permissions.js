const roles = ['owner', 'admin', 'accountant', 'project_manager', 'staff'];
const admins = ['owner', 'admin'];
const finance = ['owner', 'admin', 'accountant'];
const projectManagers = ['owner', 'admin', 'project_manager'];
const clientEditors = ['owner', 'admin', 'accountant', 'project_manager'];

const collectionPermissions = {
  clients: { read: roles, create: roles, edit: clientEditors, delete: admins },
  projects: { read: roles, create: projectManagers, edit: projectManagers, delete: admins },
  quotations: { read: roles, create: finance, edit: finance, delete: admins },
  quotation_items: { read: roles, create: finance, edit: finance, delete: finance },
  payments: { read: finance, create: finance, edit: finance, delete: admins },
  receipts: { read: finance, create: finance, edit: finance, delete: admins },
  advance_payments: { read: finance, create: finance, edit: finance, delete: admins },
  media: { read: roles, create: admins, edit: admins, delete: admins },
  website_draft: { read: roles, create: admins, edit: admins },
  website_published: { read: roles, create: admins, edit: admins },
  web_draft: { read: roles, create: admins, edit: admins },
  web_pub: { read: roles, create: admins, edit: admins },
  testimonials: { read: roles, create: admins, edit: admins, delete: admins },
  media_slots: { read: roles, create: admins, edit: admins, delete: admins },
  settings: { read: roles, create: admins, edit: admins },
  contact_info: { read: roles, create: admins, edit: admins },
  contact_submissions: { read: finance, edit: finance },
  website_requests: { read: admins, edit: admins },
  migration_status: { read: roles, create: admins, edit: admins },
  profiles: { read: roles, create: ['owner'], edit: ['owner'], delete: ['owner'] },
  client_vault: { read: admins, create: admins, edit: admins, delete: admins },
  audit_log: { read: admins },
};

const capabilities = {
  owner: ['read', 'create', 'edit', 'delete', 'manage_users', 'manage_settings', 'manage_media', 'manage_content', 'manage_payments', 'manage_documents', 'manage_projects'],
  admin: ['read', 'create', 'edit', 'delete', 'manage_settings', 'manage_media', 'manage_content', 'manage_payments', 'manage_documents', 'manage_projects'],
  accountant: ['read', 'manage_payments', 'manage_documents'],
  project_manager: ['read', 'manage_projects'],
  staff: ['read'],
};

const clientFields = {
  owner: ['name', 'contact_person', 'phone', 'project_type', 'lead_source', 'contacted_on', 'demo_on', 'handover_on', 'total_cost', 'amc_status', 'amc_renewal'],
  admin: ['name', 'contact_person', 'phone', 'project_type', 'lead_source', 'contacted_on', 'demo_on', 'handover_on', 'total_cost', 'amc_status', 'amc_renewal'],
  accountant: ['total_cost', 'amc_status', 'amc_renewal'],
  project_manager: ['name', 'contact_person', 'phone', 'project_type', 'lead_source', 'contacted_on', 'demo_on', 'handover_on'],
};

export function canRolePerform(role, action, collection) {
  if (collection) return collectionPermissions[collection]?.[action]?.includes(role) ?? false;
  return capabilities[role]?.includes(action) ?? false;
}

export function canRoleUpdateClientField(role, field) {
  return clientFields[role]?.includes(field) ?? false;
}
