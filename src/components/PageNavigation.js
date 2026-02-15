import React from 'react';
import { FiChevronLeft, FiChevronRight, FiZoomIn, FiZoomOut } from 'react-icons/fi';
import './PageNavigation.css';

const PageNavigation = ({
  currentPage,
  totalPages,
  onPageChange,
  zoom,
  onZoomChange,
}) => {
  return (
    <div className="page-navigation">
      <div className="zoom-controls">
        <button
          className="nav-btn"
          onClick={() => onZoomChange(Math.max(0.5, zoom - 0.1))}
          disabled={zoom <= 0.5}
          title="Zoom Out"
        >
          <FiZoomOut size={16} />
        </button>
        <span className="zoom-level">{Math.round(zoom * 100)}%</span>
        <button
          className="nav-btn"
          onClick={() => onZoomChange(Math.min(3, zoom + 0.1))}
          disabled={zoom >= 3}
          title="Zoom In"
        >
          <FiZoomIn size={16} />
        </button>
      </div>

      <div className="page-controls">
        <button
          className="nav-btn"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage <= 1}
          title="Previous Page"
        >
          <FiChevronLeft size={18} />
        </button>
        <div className="page-indicator">
          <input
            type="number"
            className="page-input"
            value={currentPage}
            min={1}
            max={totalPages}
            onChange={(e) => {
              const val = parseInt(e.target.value, 10);
              if (val >= 1 && val <= totalPages) {
                onPageChange(val);
              }
            }}
          />
          <span className="page-total">/ {totalPages}</span>
        </div>
        <button
          className="nav-btn"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage >= totalPages}
          title="Next Page"
        >
          <FiChevronRight size={18} />
        </button>
      </div>
    </div>
  );
};

export default PageNavigation;
