import React from 'react';
import { FiArrowLeft, FiDownload, FiEdit3 } from 'react-icons/fi';
import './Toolbar.css';

const Toolbar = ({ onBack, fileName, editCount, onDownload }) => {
  return (
    <div className="toolbar">
      <div className="toolbar-left">
        <button className="toolbar-btn back-btn" onClick={onBack} title="Back to upload">
          <FiArrowLeft size={18} />
        </button>
        <div className="toolbar-divider" />
        <span className="file-name-display" title={fileName}>
          {fileName || 'Untitled.pdf'}
        </span>
      </div>

      <div className="toolbar-center">
        <div className="edit-status">
          <FiEdit3 size={14} />
          <span>
            {editCount === 0
              ? 'No changes yet'
              : `${editCount} edit${editCount > 1 ? 's' : ''} made`}
          </span>
        </div>
      </div>

      <div className="toolbar-right">
        <button className="download-btn" onClick={onDownload} title="Download edited PDF">
          <FiDownload size={16} />
          <span>Download PDF</span>
        </button>
      </div>
    </div>
  );
};

export default Toolbar;
