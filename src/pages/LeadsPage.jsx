import { useState } from 'react';
import ExportLeadsButton from '../components/ExportLeadsButton.jsx';
import CrmWorkspace from '../features/crm/CrmWorkspace.jsx';

function LeadsPage() {
  const [selectedLeadIds, setSelectedLeadIds] = useState([]);
  return (
    <>
      <ExportLeadsButton selectedLeadIds={selectedLeadIds} setSelectedLeadIds={setSelectedLeadIds} />
      <CrmWorkspace section="leads" selectedLeadIds={selectedLeadIds} setSelectedLeadIds={setSelectedLeadIds} />
    </>
  );
}

export default LeadsPage;
