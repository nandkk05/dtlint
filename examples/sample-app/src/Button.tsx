import React from 'react';
import styled from 'styled-components';

const Wrapper = styled.div`
  color: #202124;
  padding: 17px;
  border: 1px solid #dadce0;
`;

export function Button({ label }: { label: string }) {
  return (
    <Wrapper>
      <button
        style={{
          backgroundColor: '#1A73E8',
          color: '#ffffff',
          padding: 16,
          margin: '9px',
        }}
      >
        {label}
      </button>
      <svg>
        <rect fill="#d93025" />
      </svg>
    </Wrapper>
  );
}
