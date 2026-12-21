import 'dart:async';
import 'dart:convert';
import 'dart:io' show Platform;

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

/// Lỗi trả về từ API PHP (`{"error": "..."}`) hoặc lỗi mạng.
class ApiException implements Exception {
  ApiException(this.message, [this.status = 0]);
  final String message;
  final int status;
  @override
  String toString() => message;
}

/// Client dùng chung API `api.php` với bản web React → cùng database `cafeflow_ai`.
/// App điện thoại đăng nhập bằng token (Authorization: Bearer), web dùng session + CSRF.
class Api {
  Api._();
  static final Api I = Api._();

  static String get defaultUrl => !kIsWeb && Platform.isAndroid
      // 10.0.2.2 = máy tính chạy XAMPP khi dùng Android Emulator.
      ? 'http://10.0.2.2:8080/CafeFlow_AI/api.php'
      : 'http://127.0.0.1:8080/CafeFlow_AI/api.php';

  String baseUrl = defaultUrl;
  String? token;

  /// Gọi khi token hết hạn / bị thu hồi để app quay về màn hình đăng nhập.
  VoidCallback? onUnauthorized;

  Future<void> load() async {
    final p = await SharedPreferences.getInstance();
    baseUrl = p.getString('api_url') ?? defaultUrl;
    token = p.getString('token');
  }

  Future<void> saveUrl(String url) async {
    baseUrl = url.trim();
    final p = await SharedPreferences.getInstance();
    await p.setString('api_url', baseUrl);
  }

  Future<void> _saveToken(String? t) async {
    token = t;
    final p = await SharedPreferences.getInstance();
    if (t == null) {
      await p.remove('token');
    } else {
      await p.setString('token', t);
    }
  }

  Uri _uri(String action, [Map<String, Object?>? params]) {
    final base = Uri.parse(baseUrl);
    final q = <String, String>{'action': action};
    params?.forEach((k, v) {
      if (v != null && '$v'.isNotEmpty) q[k] = '$v';
    });
    return base.replace(queryParameters: q);
  }

  Map<String, String> get _headers => {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        if (token != null) 'Authorization': 'Bearer $token',
      };

  Future<dynamic> _send(Future<http.Response> Function() call) async {
    http.Response res;
    try {
      res = await call().timeout(const Duration(seconds: 15));
    } on TimeoutException {
      throw ApiException('Máy chủ không phản hồi. Kiểm tra địa chỉ API và mạng Wi-Fi.');
    } catch (_) {
      throw ApiException('Không kết nối được máy chủ.\nKiểm tra XAMPP đang chạy và địa chỉ API.');
    }
    dynamic data;
    try {
      data = jsonDecode(utf8.decode(res.bodyBytes));
    } catch (_) {
      throw ApiException('Phản hồi máy chủ không hợp lệ (HTTP ${res.statusCode}).', res.statusCode);
    }
    if (res.statusCode >= 400) {
      final msg = data is Map && data['error'] != null ? '${data['error']}' : 'HTTP ${res.statusCode}';
      if (res.statusCode == 401 && token != null) {
        await _saveToken(null);
        onUnauthorized?.call();
      }
      throw ApiException(msg, res.statusCode);
    }
    return data;
  }

  Future<dynamic> get(String action, [Map<String, Object?>? params]) =>
      _send(() => http.get(_uri(action, params), headers: _headers));

  Future<dynamic> post(String action, [Map<String, Object?> body = const {}]) =>
      _send(() => http.post(_uri(action), headers: _headers, body: jsonEncode(body)));

  Future<Map<String, dynamic>> login(String username, String password) async {
    final r = await post('token_login', {'username': username, 'password': password, 'device': 'CafeFlow mobile'});
    await _saveToken(r['token'] as String);
    return Map<String, dynamic>.from(r['user'] as Map);
  }

  Future<void> logout() async {
    try {
      await post('logout');
    } catch (_) {}
    await _saveToken(null);
  }
}

/// PDO trả DECIMAL dạng chuỗi; chuẩn hoá về số.
double d(Object? v) => v is num ? v.toDouble() : double.tryParse('${v ?? ''}') ?? 0;
int i(Object? v) => v is int ? v : (v is num ? v.toInt() : int.tryParse('${v ?? ''}') ?? 0);
List<Map<String, dynamic>> rows(Object? v) =>
    (v as List? ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
