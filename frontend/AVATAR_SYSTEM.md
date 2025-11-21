# Avatar System Documentation

## Overview

This application now supports a comprehensive avatar system that allows users to either upload custom avatars or select from a collection of default pixel-art style avatars. The system includes:

- **Default Avatar Collection**: 15 pre-designed pixel-art avatars located in `/public/default/`
- **Custom Avatar Uploads**: Users can upload their own images (jpg, png, up to 5MB)
- **Avatar Picker Component**: A user-friendly interface for selecting default avatars
- **Consistent Avatar Display**: Unified avatar components for displaying user images across the app

## Files Added/Modified

### New Components
- `components/ui/avatar-picker.tsx` - Modal for selecting default avatars
- `components/ui/user-avatar.tsx` - Reusable component for displaying user avatars consistently

### Modified Files
- `app/dashboard/user_info/components/user-profile.tsx` - Integrated avatar picker
- `app/api/auth/route.ts` - Added support for default avatar updates
- `app/sidebar/page.tsx` - Updated to use new UserAvatar component

## Default Avatar Collection

The default avatars are located in `/public/default/` and include:

1. **Beep-Boop.gif** - Robot character
2. **Blocks.gif** - Building block character
3. **Coder.gif** - Programmer character
4. **Dark Roast.gif** - Dark coffee theme
5. **Game Handheld.gif** - Gaming device character
6. **Hipster.gif** - Stylish character
7. **Invader.gif** - Space invader style
8. **Light Brew.gif** - Light coffee theme
9. **Lumberjack.gif** - Outdoor character
10. **Mac Classic.gif** - Retro computer theme
11. **Mk II.gif** - Mark II character
12. **Player 1.png** - Classic gaming style
13. **Slime.gif** - Cute slime character
14. **Smartie.gif** - Intelligent character
15. **The Grey.gif** - Neutral gray character

## Usage

### For Users

1. **Access Avatar Settings**: Navigate to `/dashboard/user_info` and click "修改资料" (Edit Profile)
2. **Choose Avatar Type**:
   - Upload custom image OR
   - Click "选择默认头像" (Select Default Avatar)
3. **Select Default Avatar**: Browse through the collection and click to select
4. **Save Changes**: Click "保存修改" (Save Changes)

### For Developers

#### Displaying User Avatars

Use the `UserAvatar` component for consistent avatar display:

```tsx
import { UserAvatar } from "@/components/ui/user-avatar"

// Basic usage
<UserAvatar user={currentUser} />

// With custom size and styling
<UserAvatar
  user={currentUser}
  size="lg"
  className="border-2 border-blue-500"
/>
```

**Props:**
- `user`: User object with `{ id, name?, email?, avatar? }`
- `size?: "sm" | "md" | "lg" | "xl"` - Avatar size (default: "md")
- `className?: string` - Additional CSS classes
- `showFallback?: boolean` - Show initials fallback (default: true)

#### Avatar Picker Component

Use the `AvatarPicker` component to allow users to select default avatars:

```tsx
import { AvatarPicker } from "@/components/ui/avatar-picker"

const [isAvatarPickerOpen, setIsAvatarPickerOpen] = useState(false)

<AvatarPicker
  isOpen={isAvatarPickerOpen}
  onClose={() => setIsAvatarPickerOpen(false)}
  currentAvatar={user?.avatar}
  onSelectAvatar={(avatarPath) => {
    // Handle avatar selection
    console.log('Selected avatar:', avatarPath)
  }}
/>
```

### API Integration

The avatar system integrates with the existing auth API:

#### Update User Avatar (Custom Upload)
```javascript
// FormData for file upload
const formData = new FormData()
formData.append("action", "update")
formData.append("userId", user.id)
formData.append("avatar", file) // File object

const response = await fetch("/api/auth", {
  method: "PUT",
  body: formData
})
```

#### Update User Avatar (Default Selection)
```javascript
// JSON for default avatar selection
const response = await fetch("/api/auth", {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    action: "update",
    userId: user.id,
    avatar: "/default/Coder.gif" // Default avatar path
  })
})
```

## Avatar Storage

### Custom Avatars
- **Location**: `/public/avatars/`
- **Naming**: `{userId}-{timestamp}.{extension}`
- **Cleanup**: Old custom avatars are automatically deleted when switching to default avatars

### Default Avatars
- **Location**: `/public/default/`
- **Paths**: Stored as `/default/{filename}` in user data
- **Maintenance**: No cleanup needed as these are static assets

## Features

### Avatar Picker Features
- **Grid Layout**: 4-6 columns responsive grid
- **Visual Indicators**:
  - Current avatar highlighted with green ring
  - Selected avatar highlighted with blue ring
  - Hover effects for better UX
- **Scroll Area**: Scrollable container for large collections
- **Avatar Preview**: Shows selected avatar before confirmation

### Profile Management Features
- **Dual Options**: Users can choose between custom upload or default selection
- **Visual Feedback**: Shows selected default avatar name
- **Confirmation**: Clear indication of current avatar in profile
- **Cleanup**: Automatic cleanup of old custom avatars when switching to defaults

## Technical Details

### Avatar Path Handling
- **Custom Avatars**: `/avatars/{userId}-{timestamp}.ext`
- **Default Avatars**: `/default/{filename}`
- **Detection**: `avatar?.startsWith('/default/')` to identify default avatars

### Fallback System
- **Primary**: User's uploaded avatar or selected default avatar
- **Fallback**: User's name/email initial in blue circle
- **Default**: "?" if no name or email available

### File Upload Constraints
- **Supported Formats**: jpg, png, gif
- **Maximum Size**: 5MB
- **Storage**: Automatic file cleanup on avatar changes

## Future Enhancements

Potential improvements to consider:
1. **Avatar Categories**: Group default avatars by theme
2. **Custom Default Avatars**: Allow admins to add new default avatars
3. **Avatar History**: Keep history of recent avatars
4. **Bulk Avatar Management**: Admin tools for avatar management
5. **Animated Avatar Support**: Enhanced support for GIF animations
6. **Avatar Cropping**: Built-in image editing for custom uploads

## Troubleshooting

### Common Issues
1. **Avatar Not Displaying**: Check file paths and permissions
2. **Default Avatar Not Saving**: Verify API response handling
3. **Custom Upload Failing**: Check file size and format constraints
4. **Old Avatar Not Cleanup**: Verify file deletion permissions

### Debugging
- Check browser console for avatar loading errors
- Verify network requests to `/api/auth` endpoint
- Confirm file permissions in `/public/avatars/` directory
- Validate user data structure includes `avatar` field