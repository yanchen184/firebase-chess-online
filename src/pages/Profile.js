import React from 'react';
import { useAuth } from '../hooks/useAuth';
import { LOBBY_ORIGIN } from '../lobby';

/** 個人資料：暱稱由遊戲王大廳管理，這裡只顯示。 */
const Profile = () => {
  const { currentUser } = useAuth();

  return (
    <div className="max-w-md mx-auto bg-white rounded-lg overflow-hidden shadow-lg p-6">
      <h2 className="text-2xl font-bold text-center mb-6">個人資料</h2>
      <dl className="space-y-3 text-gray-700">
        <div>
          <dt className="text-sm font-bold">暱稱</dt>
          <dd>{currentUser?.displayName}</dd>
        </div>
        <div>
          <dt className="text-sm font-bold">玩家代碼</dt>
          <dd><code className="bg-gray-100 px-1 rounded select-all break-all">{currentUser?.uid}</code></dd>
        </div>
      </dl>
      <p className="text-sm text-gray-600 mt-6">
        暱稱請到 <a className="text-blue-600 underline" href={LOBBY_ORIGIN}>遊戲王大廳</a> 修改。
      </p>
    </div>
  );
};

export default Profile;
