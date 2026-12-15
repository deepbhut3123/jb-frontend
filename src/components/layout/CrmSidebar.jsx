import {
  ContactRound,
  ClipboardCheck,
  FileClock,
  FileText,
  ReceiptText,
  ScrollText,
  BarChart3,
  FolderTree,
  LayoutDashboard,
  MessageCircle,
  Package,
  ShieldCheck,
  UserRound,
  Settings,
  UsersRound,
} from "lucide-react";
import { canOpenSettings, canView } from "../../utils/permissions.js";
import icon from "../../assets/jb-corporation-icon.png";

const navigationItems = [
  { icon: LayoutDashboard, label: "Dashboard", key: "dashboard" },
  { icon: ContactRound, label: "Leads", key: "leads" },
  { icon: UsersRound, label: "Customers", key: "customers" },
  { icon: ScrollText, label: "Quotations", key: "quotations" },
  { icon: ClipboardCheck, label: "Sales Orders", key: "salesOrders" },
  { icon: ReceiptText, label: "Invoices", key: "invoices" },
  { icon: FileClock, label: "Proforma Invoices", key: "proformaInvoices" },
  { icon: Package, label: "Products", key: "products" },
  { icon: BarChart3, label: "Reports", key: "reports" },
  { icon: FolderTree, label: "Categories", key: "categories" },
  { icon: Settings, label: "Settings", key: "settings" },
  { icon: UserRound, label: "User Management", key: "users" },
  { icon: ShieldCheck, label: "Roles & Permissions", key: "roles", adminOnly: true },
  { icon: MessageCircle, label: "Integrations", key: "whatsapp", adminOnly: true },
];

function CrmSidebar({
  activeSection,
  isAdmin,
  session,
  onNavigate,
  onExpand,
  onCollapse,
}) {
  function handleFocus(event) {
    const previousElement = event.relatedTarget;
    if (previousElement && !event.currentTarget.contains(previousElement)) onExpand();
  }

  return (
    <aside className="crm-sidebar" onMouseMove={onExpand} onMouseLeave={onCollapse} onFocus={handleFocus} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) onCollapse(); }}>
      <div className="crm-brand">
        <span className="crm-brand-mark"><img src={icon} alt="" aria-hidden="true" /></span>
        <span className="crm-brand-name">JB Corporation</span>
      </div>
      <nav className="crm-navigation" aria-label="CRM navigation">
        {navigationItems.filter((item) => item.adminOnly ? isAdmin : item.key === "settings" ? canOpenSettings(session.user) : canView(session.user, item.key)).map((item) => {
          const MenuIcon = item.icon;
          return (
            <button
              className={activeSection === item.key ? "active" : ""}
              data-tooltip={item.label}
              title={item.label}
              key={item.key}
              type="button"
              onClick={() => onNavigate(item.key)}
            >
              <MenuIcon className={`sidebar-item-icon sidebar-icon-${item.key}`} aria-hidden="true" size={19} strokeWidth={1.9} />
              <span className="sidebar-label">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}

export default CrmSidebar;
