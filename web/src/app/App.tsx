import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AuthProvider } from '../features/auth/AuthProvider';
import { SignInScreen } from '../features/auth/SignInScreen';
import { HomeScreen } from '../features/home/HomeScreen';
import { LibraryScreen } from '../features/library/LibraryScreen';
import { ChatsScreen } from '../features/chat/ChatsScreen';
import { ChatScreen } from '../features/chat/ChatScreen';
import { ItemScreen } from '../features/item/ItemScreen';
import { RequireOwner } from './RequireOwner';
import { AppLayout } from './AppLayout';

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/signin" element={<SignInScreen />} />
          <Route element={<RequireOwner />}>
            <Route element={<AppLayout />}>
              <Route index element={<HomeScreen />} />
              <Route path="library" element={<LibraryScreen />} />
              <Route path="chats" element={<ChatsScreen />} />
              <Route path="chat/:id" element={<ChatScreen />} />
              <Route path="item/:id" element={<ItemScreen />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
