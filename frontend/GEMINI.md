# Project Overview

This is a Next.js web application for social science simulations. The application is named "Society Zero Universe" and its purpose is to provide a platform for social science experiments and simulations. It appears to use a multi-backend architecture, with separate services for "pro" and "basic" features.

The frontend is built with Next.js, React, and TypeScript. It uses Tailwind CSS for styling, along with a variety of UI components from `@radix-ui` and other libraries. The application includes features for user authentication, a dashboard, and various tools for running and analyzing simulations.

## Building and Running

To build and run this project, you can use the following commands:

*   **Development:** `pnpm dev`
*   **Production Build:** `pnpm build`
*   **Start Production Server:** `pnpm start`
*   **Lint:** `pnpm lint`

*Note: The project uses pnpm as the package manager. You may need to install it if you haven't already.*

## Development Conventions

*   **Authentication:** The application uses a custom `AuthProvider` and `useAuth` hook for managing user authentication.
*   **Styling:** The project uses Tailwind CSS for styling.
*   **API:** The application communicates with backend services through API endpoints that are rewritten using Next.js rewrites. There are separate endpoints for "pro" and "basic" versions of the API.
*   **Components:** The project uses a combination of custom components and components from the `@radix-ui` library.
*   **State Management:** The project appears to use a combination of React context and custom hooks for state management.
