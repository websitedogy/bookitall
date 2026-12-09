import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';
import 'package:http/http.dart' as http;
import '../../data/api.dart';
import '../../data/booking.dart';
import '../../theme/app_colors.dart';
import 'checkout_page.dart';
import 'pickup_map_page.dart';

class ListingBookPage extends StatefulWidget {
  const ListingBookPage({super.key, required this.draft, this.startScheduled = false});

  final BookingDraft draft;
  final bool startScheduled;

  @override
  State<ListingBookPage> createState() => _ListingBookPageState();
}

class _ListingBookPageState extends State<ListingBookPage> {
  final _house = TextEditingController();
  final _building = TextEditingController();
  final _address = TextEditingController();
  final _drop = TextEditingController();
  final _notes = TextEditingController();
  final _guestName = TextEditingController();
  final _guestPhone = TextEditingController();
  late String _checkIn;
  late String _checkOut;
  late String _scheduledAt;
  String? _roomName;
  String? _selectedService;
  int _roomsCount = 1;
  int _guests = 2;
  int _children = 0;
  int _travelers = 1;
  bool _schedule = false;
  String _error = '';
  double? _lat;
  double? _lng;

  bool get _isStay => widget.draft.isHotel || widget.draft.isTour;

  HotelRoomOption? get _selectedRoom {
    if (widget.draft.rooms.isEmpty) return null;
    if (_roomName == null) return widget.draft.rooms.first;
    for (final room in widget.draft.rooms) {
      if (room.name == _roomName) return room;
    }
    return widget.draft.rooms.first;
  }

  int get _availableRooms {
    final count = _selectedRoom?.available ?? 1;
    return count > 0 ? count : 1;
  }

  int get _maxPerRoom {
    final max = _selectedRoom?.occupancy ?? widget.draft.maxGuests ?? 2;
    return max > 0 ? max : 2;
  }

  int get _maxTotalPersons => (_maxPerRoom * _roomsCount).clamp(1, 100);

  bool get _childrenAllowed => !widget.draft.childPolicy.toLowerCase().contains('not allowed');

  int get _maxTravelers {
    final max = widget.draft.maxGroupSize;
    return (max != null && max > 0) ? max : 20;
  }

  double get _activeUnitPrice {
    if (widget.draft.isHotel) return _selectedRoom?.rate ?? widget.draft.unitPrice;
    if (_selectedService != null && widget.draft.serviceOptions.isNotEmpty) {
      for (final opt in widget.draft.serviceOptions) {
        if (opt.name == _selectedService && opt.amount > 0) return opt.amount;
      }
    }
    return widget.draft.unitPrice;
  }

  void _clampOccupancy() {
    if (_roomsCount < 1) _roomsCount = 1;
    if (_roomsCount > _availableRooms) _roomsCount = _availableRooms;
    final maxTotal = _maxTotalPersons;
    if (_guests < 1) _guests = 1;
    if (_guests > maxTotal) _guests = maxTotal;
    if (!_childrenAllowed) {
      _children = 0;
    } else {
      final maxChildren = (maxTotal - _guests).clamp(0, maxTotal);
      if (_children < 0) _children = 0;
      if (_children > maxChildren) _children = maxChildren;
    }
  }

  @override
  void initState() {
    super.initState();
    _address.text = widget.draft.address ?? '';
    _drop.text = widget.draft.dropAddress ?? '';
    _notes.text = widget.draft.notes ?? '';
    _guestName.text = widget.draft.guestName ?? SessionStore.fullName ?? '';
    _guestPhone.text = widget.draft.guestPhone ?? SessionStore.phone ?? '';
    _checkIn = widget.draft.checkIn ?? localDate(1);
    _checkOut = widget.draft.checkOut ?? localDate(2);
    _scheduledAt = widget.draft.scheduledAt ?? '${localDate(1)}T10:00';
    _roomName = widget.draft.roomName ?? (widget.draft.rooms.isNotEmpty ? widget.draft.rooms.first.name : null);
    _selectedService = widget.draft.selectedService ??
        (widget.draft.serviceOptions.isNotEmpty ? widget.draft.serviceOptions.first.name : null);
    _roomsCount = widget.draft.quantity > 0 ? widget.draft.quantity : 1;
    _guests = widget.draft.guests ?? 2;
    _children = widget.draft.children ?? 0;
    _travelers = (widget.draft.travelers ?? 1).clamp(1, _maxTravelers);
    _clampOccupancy();
    _schedule = widget.startScheduled;
  }

  @override
  void dispose() {
    _house.dispose();
    _building.dispose();
    _address.dispose();
    _drop.dispose();
    _notes.dispose();
    _guestName.dispose();
    _guestPhone.dispose();
    super.dispose();
  }

  String _exactAddress() {
    final pin = [_house.text.trim(), _building.text.trim()].where((p) => p.isNotEmpty).join(', ');
    final rest = _address.text.trim();
    if (pin.isEmpty) return rest;
    if (rest.isEmpty) return pin;
    if (rest.toLowerCase().contains(pin.toLowerCase())) return rest;
    return '$pin, $rest';
  }

  BookingDraft _buildDraft(String when) {
    final address = _exactAddress();
    return BookingDraft(
      listingId: widget.draft.listingId,
      title: widget.draft.title,
      vendor: widget.draft.vendor,
      location: widget.draft.location,
      image: widget.draft.image,
      categoryId: widget.draft.categoryId,
      category: widget.draft.category,
      unitPrice: _activeUnitPrice,
      priceUnit: widget.draft.priceUnit,
      scheduledAt: widget.draft.isHotel ? null : when,
      address: widget.draft.isTour ? null : address,
      notes: _notes.text.trim().isEmpty ? null : _notes.text.trim(),
      checkIn: widget.draft.isHotel ? _checkIn : null,
      checkOut: widget.draft.isHotel ? _checkOut : null,
      travelers: widget.draft.isTour ? _travelers : null,
      pickupAddress: widget.draft.isCab ? address : null,
      dropAddress: widget.draft.isCab && _drop.text.trim().isNotEmpty ? _drop.text.trim() : null,
      customerLat: _lat,
      customerLng: _lng,
      quantity: widget.draft.isHotel ? _roomsCount : (widget.draft.isTour ? _travelers : widget.draft.quantity),
      guests: widget.draft.isHotel ? _guests : null,
      children: widget.draft.isHotel ? (_childrenAllowed ? _children : 0) : null,
      roomName: widget.draft.isHotel ? _selectedRoom?.name : null,
      guestName: widget.draft.isHotel && _guestName.text.trim().isNotEmpty ? _guestName.text.trim() : widget.draft.guestName,
      guestPhone: widget.draft.isHotel && _guestPhone.text.trim().isNotEmpty ? _guestPhone.text.trim() : widget.draft.guestPhone,
      selectedService: _selectedService,
      childPolicy: widget.draft.childPolicy,
      maxGuests: widget.draft.maxGuests,
      maxGroupSize: widget.draft.maxGroupSize,
      rooms: widget.draft.rooms,
      serviceOptions: widget.draft.serviceOptions,
    );
  }

  bool _validate() {
    if (widget.draft.isHotel) {
      if (_checkIn.compareTo(_today()) < 0) {
        setState(() => _error = 'Check-in cannot be in the past');
        return false;
      }
      final inn = DateTime.tryParse(_checkIn);
      final out = DateTime.tryParse(_checkOut);
      if (inn == null || out == null || !out.isAfter(inn)) {
        setState(() => _error = 'Check-out must be after check-in');
        return false;
      }
      if (_guestName.text.trim().isEmpty) {
        setState(() => _error = 'Enter your name for the stay');
        return false;
      }
      if (!RegExp(r'^\d{10}$').hasMatch(_guestPhone.text.trim())) {
        setState(() => _error = 'Enter a valid 10-digit mobile number');
        return false;
      }
      if (_roomsCount < 1 || _roomsCount > _availableRooms) {
        setState(() => _error = 'Only $_availableRooms room(s) available for this room type');
        return false;
      }
      if (!_childrenAllowed && _children > 0) {
        setState(() => _error = 'Children are not allowed at this property');
        return false;
      }
      if (_guests < 1 || (_guests + _children) > _maxTotalPersons) {
        setState(() => _error = 'Vendor allows up to $_maxPerRoom person(s) per room ($_maxTotalPersons total)');
        return false;
      }
      return true;
    }
    if (_isStay) {
      if (_travelers < 1 || _travelers > _maxTravelers) {
        setState(() => _error = 'Travelers must be between 1 and $_maxTravelers');
        return false;
      }
      return true;
    }
    if (_house.text.trim().isEmpty && _building.text.trim().isEmpty) {
      setState(() => _error = 'Add house / flat number or building name.');
      return false;
    }
    if (_exactAddress().trim().isEmpty) {
      setState(() => _error = 'Add house / building number and the service location first.');
      return false;
    }
    return true;
  }

  void _goCheckout(String when) {
    setState(() => _error = '');
    if (!_validate()) return;
    Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => CheckoutPage(draft: _buildDraft(when))),
    );
  }

  Future<void> _openLocationSheet() async {
    setState(() => _error = '');
    if (widget.draft.isHotel) {
      final inn = DateTime.tryParse(_checkIn);
      final out = DateTime.tryParse(_checkOut);
      if (inn != null && out != null && !out.isAfter(inn)) {
        setState(() => _error = 'Check-out must be after check-in');
        return;
      }
    }
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.white,
      barrierColor: const Color(0x8C071614),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28))),
      builder: (sheet) {
        var localError = '';
        return Padding(
          padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(sheet).bottom),
          child: StatefulBuilder(
            builder: (sheetContext, setSheet) {
              return SafeArea(
                top: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Center(
                        child: Container(
                          width: 40,
                          height: 4,
                          decoration: BoxDecoration(
                            color: const Color(0xFFEADFCD),
                            borderRadius: BorderRadius.circular(99),
                          ),
                        ),
                      ),
                      const SizedBox(height: 14),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text('Your location', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: Color(0xFF12241F))),
                                SizedBox(height: 4),
                                Text('Use GPS, or add house / flat details.', style: TextStyle(fontSize: 13, height: 1.35, color: Color(0xFF7A6A52))),
                              ],
                            ),
                          ),
                          IconButton(
                            onPressed: () => Navigator.of(sheet).pop(),
                            style: IconButton.styleFrom(backgroundColor: const Color(0xFFF4EFE4)),
                            icon: const Icon(Icons.close, size: 18, color: Color(0xFF5B6E68)),
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),
                      FilledButton.icon(
                        onPressed: () async {
                          Navigator.of(sheet).pop();
                          await _openExactMap();
                        },
                        icon: const Icon(Icons.my_location, size: 18),
                        label: const Text('Use exact location'),
                        style: FilledButton.styleFrom(
                          backgroundColor: const Color(0xFF0F3D38),
                          minimumSize: const Size.fromHeight(44),
                          shape: const StadiumBorder(),
                        ),
                      ),
                      const Padding(
                        padding: EdgeInsets.symmetric(vertical: 16),
                        child: Row(
                          children: [
                            Expanded(child: Divider(color: Color(0xFFEFE6D4))),
                            Padding(
                              padding: EdgeInsets.symmetric(horizontal: 10),
                              child: Text(
                                'OR ENTER ADDRESS',
                                style: TextStyle(fontSize: 11, letterSpacing: 1.2, fontWeight: FontWeight.w700, color: Color(0xFFB3A48C)),
                              ),
                            ),
                            Expanded(child: Divider(color: Color(0xFFEFE6D4))),
                          ],
                        ),
                      ),
                      DecoratedBox(
                        decoration: BoxDecoration(
                          color: const Color(0xFFF7F3EA),
                          borderRadius: BorderRadius.circular(16),
                        ),
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            children: [
                              Row(
                                children: [
                                  Expanded(child: TextField(controller: _house, decoration: _sheetDec('House / flat', '12A'))),
                                  const SizedBox(width: 8),
                                  Expanded(child: TextField(controller: _building, decoration: _sheetDec('Building', 'Name'))),
                                ],
                              ),
                              const SizedBox(height: 8),
                              TextField(controller: _address, minLines: 2, maxLines: 3, decoration: _sheetDec('Street, area, city', 'Road, area, city')),
                            ],
                          ),
                        ),
                      ),
                      if (localError.isNotEmpty) ...[
                        const SizedBox(height: 10),
                        Text(localError, style: const TextStyle(color: Color(0xFFB91C1C), fontSize: 13)),
                      ],
                      const SizedBox(height: 12),
                      FilledButton(
                        onPressed: () {
                          if (_house.text.trim().isEmpty && _building.text.trim().isEmpty) {
                            setSheet(() => localError = 'Add house / flat number or building name.');
                            return;
                          }
                          if (_address.text.trim().isEmpty) {
                            setSheet(() => localError = 'Add the area and city too.');
                            return;
                          }
                          Navigator.of(sheet).pop();
                          _goCheckout(widget.draft.isHotel ? _checkIn : _scheduledAt);
                        },
                        style: FilledButton.styleFrom(
                          backgroundColor: const Color(0xFFF4EFE4),
                          foregroundColor: const Color(0xFF12241F),
                          minimumSize: const Size.fromHeight(44),
                          shape: const StadiumBorder(),
                        ),
                        child: const Text('Continue with address'),
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
        );
      },
    );
  }

  Future<void> _openExactMap() async {
    await _detect();
    if (!mounted || _lat == null || _lng == null) return;
    final picked = await Navigator.of(context).push<PickupResult>(
      MaterialPageRoute<PickupResult>(
        builder: (_) => PickupMapPage(
          lat: _lat!,
          lng: _lng!,
          house: _house.text,
          building: _building.text,
          address: _address.text,
        ),
      ),
    );
    if (!mounted || picked == null) return;
    setState(() {
      _house.text = picked.house;
      _building.text = picked.building;
      _address.text = picked.address;
      _lat = picked.lat;
      _lng = picked.lng;
    });
    _goCheckout(widget.draft.isHotel ? _checkIn : _scheduledAt);
  }

  Future<void> _detect() async {
    setState(() => _error = '');
    try {
      final enabled = await Geolocator.isLocationServiceEnabled();
      if (!enabled) throw Exception('Turn on location so we can send the vendor to you.');
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
        throw Exception('Turn on location so we can send the vendor to you.');
      }
      final position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 12)),
      );
      final uri = Uri.https('nominatim.openstreetmap.org', '/reverse', {
        'lat': position.latitude.toStringAsFixed(6),
        'lon': position.longitude.toStringAsFixed(6),
        'format': 'jsonv2',
        'addressdetails': '1',
        'zoom': '18',
        'accept-language': 'en',
      });
      final response = await http.get(uri, headers: {'User-Agent': 'BookItAll/1.0'});
      if (response.statusCode != 200) throw Exception('Could not read address');
      final json = jsonDecode(response.body);
      if (json is! Map) throw Exception('Could not read address');
      final address = json['address'];
      String pick(List<String> keys) {
        if (address is! Map) return '';
        for (final key in keys) {
          final value = address[key];
          if (value is String && value.trim().isNotEmpty) return value.trim();
        }
        return '';
      }

      final house = pick(['house_number', 'housenumber']);
      final rawBuilding = pick(['amenity', 'shop', 'office', 'tourism', 'leisure']);
      final named = json['name'] is String ? (json['name'] as String).trim() : '';
      final type = json['addresstype'] is String ? json['addresstype'] as String : '';
      const areas = {'suburb', 'village', 'hamlet', 'town', 'city', 'neighbourhood', 'neighborhood', 'road', 'county'};
      final building = rawBuilding.isNotEmpty && rawBuilding.toLowerCase() != 'yes'
          ? rawBuilding
          : named.isNotEmpty && named.toLowerCase() != 'yes' && !areas.contains(type)
            ? named
            : '';
      final road = pick(['road', 'pedestrian', 'neighbourhood', 'suburb']);
      final area = pick(['suburb', 'neighbourhood', 'city_district']);
      final city = pick(['city', 'town', 'village', 'county']);
      final state = pick(['state']);
      final full = [
        if (road.isNotEmpty) road,
        if (area.isNotEmpty && area != road) area,
        if (city.isNotEmpty) city,
        if (state.isNotEmpty) state,
      ].join(', ');
      if (!mounted) return;
      setState(() {
        if (house.isNotEmpty) _house.text = house;
        if (building.isNotEmpty) _building.text = building;
        _address.text = full.isNotEmpty ? full : '${position.latitude}, ${position.longitude}';
        _lat = position.latitude;
        _lng = position.longitude;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  String _today() {
    final now = DateTime.now();
    return '${now.year}-${pad2(now.month)}-${pad2(now.day)}';
  }

  void _bookNow() {
    if (widget.draft.isHotel) {
      _goCheckout(_checkIn);
      return;
    }
    setState(() {
      _error = '';
      _schedule = false;
      if (widget.draft.isTour) {
        _scheduledAt = '${_today()}T10:00';
      } else {
        final soon = DateTime.now().add(const Duration(minutes: 30));
        _scheduledAt = '${soon.year}-${pad2(soon.month)}-${pad2(soon.day)}T${pad2(soon.hour)}:${pad2(soon.minute)}';
      }
    });
    _openLocationSheet();
  }

  void _scheduleTap() {
    if (widget.draft.isHotel) {
      _goCheckout(_checkIn);
      return;
    }
    if (!_schedule) {
      setState(() {
        _schedule = true;
        _error = '';
      });
      return;
    }
    _openLocationSheet();
  }

  Future<void> _pickDate({required bool checkIn}) async {
    final initial = DateTime.tryParse(checkIn ? _checkIn : _checkOut) ?? DateTime.now().add(const Duration(days: 1));
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime.now(),
      lastDate: DateTime.now().add(const Duration(days: 365)),
    );
    if (picked == null) return;
    final value = '${picked.year}-${pad2(picked.month)}-${pad2(picked.day)}';
    setState(() {
      if (checkIn) {
        _checkIn = value;
        final inn = DateTime.tryParse(value);
        final out = DateTime.tryParse(_checkOut);
        if (inn != null && (out == null || !out.isAfter(inn))) {
          final next = inn.add(const Duration(days: 1));
          _checkOut = '${next.year}-${pad2(next.month)}-${pad2(next.day)}';
        }
      } else {
        _checkOut = value;
      }
    });
  }

  Future<void> _pickSlot() async {
    final parsed = DateTime.tryParse(_scheduledAt) ?? DateTime.now().add(const Duration(days: 1));
    final date = await showDatePicker(
      context: context,
      initialDate: parsed,
      firstDate: DateTime.now(),
      lastDate: DateTime.now().add(const Duration(days: 365)),
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(parsed));
    if (time == null || !mounted) return;
    setState(() {
      _scheduledAt = '${date.year}-${pad2(date.month)}-${pad2(date.day)}T${pad2(time.hour)}:${pad2(time.minute)}';
    });
  }

  InputDecoration _dec(String hint) {
    return InputDecoration(
      hintText: hint,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
    );
  }

  InputDecoration _sheetDec(String label, String hint) {
    return InputDecoration(
      labelText: label,
      hintText: hint,
      filled: true,
      fillColor: Colors.white,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFEADFCD))),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFF0F766E))),
      contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
    );
  }

  @override
  Widget build(BuildContext context) {
    final unit = priceUnitWord(widget.draft.priceUnit);
    return Scaffold(
      backgroundColor: AppColors.cream,
      appBar: AppBar(title: const Text('Book')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
        children: [
          Text(widget.draft.title, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w600)),
          if (widget.draft.vendor.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(widget.draft.vendor, style: const TextStyle(color: AppColors.textMuted)),
          ],
          const SizedBox(height: 12),
          Text.rich(
            TextSpan(
              text: inr(_activeUnitPrice),
              style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700),
              children: [
                if (unit.isNotEmpty)
                  TextSpan(
                    text: '  $unit',
                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: AppColors.textMuted),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 20),
          if (widget.draft.isHotel) ...[
            if (widget.draft.rooms.isNotEmpty) ...[
              DropdownButtonFormField<String>(
                initialValue: _selectedRoom?.name,
                decoration: const InputDecoration(labelText: 'Room type'),
                isExpanded: true,
                items: widget.draft.rooms
                    .map((room) => DropdownMenuItem(
                          value: room.name,
                          child: Text('${room.name} · ${inr(room.rate)} (max ${room.occupancy} persons)', overflow: TextOverflow.ellipsis),
                        ))
                    .toList(),
                onChanged: (value) {
                  if (value == null) return;
                  setState(() {
                    _roomName = value;
                    _error = '';
                    _clampOccupancy();
                  });
                },
              ),
              const SizedBox(height: 12),
            ],
            Row(
              children: [
                Expanded(child: _tapField('Check-in', _checkIn, () => _pickDate(checkIn: true))),
                const SizedBox(width: 12),
                Expanded(child: _tapField('Check-out', _checkOut, () => _pickDate(checkIn: false))),
              ],
            ),
            const SizedBox(height: 12),
            TextField(controller: _guestName, decoration: const InputDecoration(labelText: 'Your name')),
            const SizedBox(height: 12),
            TextField(
              controller: _guestPhone,
              keyboardType: TextInputType.phone,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
              decoration: const InputDecoration(labelText: 'Mobile number', hintText: '10-digit mobile'),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: DropdownButtonFormField<int>(
                    initialValue: _roomsCount,
                    decoration: InputDecoration(labelText: 'Rooms ($_availableRooms avail.)'),
                    items: List.generate(_availableRooms, (i) => i + 1)
                        .map((n) => DropdownMenuItem(value: n, child: Text('$n room${n == 1 ? '' : 's'}')))
                        .toList(),
                    onChanged: (value) {
                      if (value == null) return;
                      setState(() {
                        _roomsCount = value;
                        _error = '';
                        _clampOccupancy();
                      });
                    },
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: DropdownButtonFormField<int>(
                    initialValue: _guests.clamp(1, _maxTotalPersons),
                    decoration: InputDecoration(labelText: 'Members (max $_maxTotalPersons)'),
                    items: List.generate(_maxTotalPersons, (i) => i + 1)
                        .map((n) => DropdownMenuItem(value: n, child: Text('$n member${n == 1 ? '' : 's'}')))
                        .toList(),
                    onChanged: (value) {
                      if (value == null) return;
                      setState(() {
                        _guests = value;
                        _error = '';
                        _clampOccupancy();
                      });
                    },
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              'Vendor allows up to $_maxPerRoom person(s) per room ($_maxTotalPersons total for $_roomsCount room(s)).',
              style: const TextStyle(color: Color(0xFF5B6E68), fontSize: 12),
            ),
            const SizedBox(height: 12),
            if (_childrenAllowed)
              DropdownButtonFormField<int>(
                initialValue: _children.clamp(0, (_maxTotalPersons - _guests).clamp(0, _maxTotalPersons)),
                decoration: const InputDecoration(labelText: 'Children'),
                items: List.generate((_maxTotalPersons - _guests).clamp(0, _maxTotalPersons) + 1, (i) => i)
                    .map((n) => DropdownMenuItem(value: n, child: Text(n == 0 ? 'No children' : '$n child${n == 1 ? '' : 'ren'}')))
                    .toList(),
                onChanged: (value) {
                  if (value == null) return;
                  setState(() {
                    _children = value;
                    _error = '';
                  });
                },
              )
            else
              const Text('Children are not allowed at this property.', style: TextStyle(color: Color(0xFF7A6A52), fontSize: 12)),
            const SizedBox(height: 12),
            TextField(controller: _notes, decoration: _dec('Any special request')),
            const SizedBox(height: 8),
            const Text('Estimated before tax. Tax is added at checkout.', style: TextStyle(color: AppColors.textMuted, fontSize: 13)),
          ] else if (widget.draft.isTour) ...[
            DropdownButtonFormField<int>(
              initialValue: _travelers.clamp(1, _maxTravelers),
              decoration: InputDecoration(labelText: widget.draft.maxGroupSize != null ? 'Travelers (max $_maxTravelers)' : 'Travelers'),
              items: List.generate(_maxTravelers, (i) => i + 1)
                  .map((n) => DropdownMenuItem(value: n, child: Text('$n traveler${n == 1 ? '' : 's'}')))
                  .toList(),
              onChanged: (value) {
                if (value == null) return;
                setState(() => _travelers = value);
              },
            ),
            const SizedBox(height: 12),
            if (_schedule) ...[
              _tapField('Travel date', _scheduledAt.substring(0, 10), () async {
                final parsed = DateTime.tryParse(_scheduledAt) ?? DateTime.now().add(const Duration(days: 1));
                final picked = await showDatePicker(
                  context: context,
                  initialDate: parsed,
                  firstDate: DateTime.now(),
                  lastDate: DateTime.now().add(const Duration(days: 365)),
                );
                if (picked == null) return;
                setState(() => _scheduledAt = '${picked.year}-${pad2(picked.month)}-${pad2(picked.day)}T10:00');
              }),
              const SizedBox(height: 12),
            ],
            TextField(controller: _notes, decoration: _dec('Any special request')),
            const SizedBox(height: 8),
            const Text('Estimated before tax. Tax is added at checkout.', style: TextStyle(color: AppColors.textMuted, fontSize: 13)),
          ] else ...[
            if (!widget.draft.isCab && widget.draft.serviceOptions.isNotEmpty) ...[
              DropdownButtonFormField<String>(
                initialValue: _selectedService,
                isExpanded: true,
                decoration: const InputDecoration(labelText: 'Select service offered by this vendor'),
                items: widget.draft.serviceOptions
                    .map((opt) => DropdownMenuItem(
                          value: opt.name,
                          child: Text(
                            opt.amount > 0 ? '${opt.name} · ${inr(opt.amount)}' : opt.name,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ))
                    .toList(),
                onChanged: (value) {
                  if (value == null) return;
                  setState(() => _selectedService = value);
                },
              ),
              const SizedBox(height: 12),
            ],
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(color: const Color(0xFFFFFDF8), borderRadius: BorderRadius.circular(20), border: Border.all(color: const Color(0xFFE6DCC8))),
              child: const Row(
                children: [
                  Icon(Icons.location_on_outlined, color: Color(0xFF0F766E)),
                  SizedBox(width: 10),
                  Expanded(child: Text('Your service location is added after you choose Book now or Schedule.', style: TextStyle(color: Color(0xFF5B6E68), height: 1.35))),
                ],
              ),
            ),
            if (widget.draft.isCab) ...[
              const SizedBox(height: 10),
              TextField(controller: _drop, decoration: _dec('Drop location')),
            ],
            if (_schedule) ...[
              const SizedBox(height: 12),
              _tapField('When', formatSlotLabel(_scheduledAt), _pickSlot),
            ],
          ],
          if (_error.isNotEmpty) ...[
            const SizedBox(height: 12),
            Text(_error, style: const TextStyle(color: Color(0xFFB91C1C))),
          ],
          const SizedBox(height: 8),
          const Text(
            'Book now starts today. Schedule is for a later time.',
            textAlign: TextAlign.center,
            style: TextStyle(color: Color(0xFF7A6A52), fontSize: 12),
          ),
          const SizedBox(height: 12),
          if (widget.draft.isHotel)
            FilledButton(
              onPressed: () => _goCheckout(_checkIn),
              style: FilledButton.styleFrom(
                backgroundColor: AppColors.primary,
                minimumSize: const Size.fromHeight(48),
                shape: const StadiumBorder(),
              ),
              child: const Text('Continue to checkout'),
            )
          else
            Row(
              children: [
                Expanded(
                  child: FilledButton(
                    onPressed: _bookNow,
                    style: FilledButton.styleFrom(
                      backgroundColor: AppColors.primary,
                      minimumSize: const Size.fromHeight(48),
                      shape: const StadiumBorder(),
                    ),
                    child: const Text('Book now'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: OutlinedButton(
                    onPressed: _scheduleTap,
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size.fromHeight(48),
                      shape: const StadiumBorder(),
                      foregroundColor: AppColors.text,
                    ),
                    child: const Text('Schedule'),
                  ),
                ),
              ],
            ),
        ],
      ),
    );
  }

  Widget _tapField(String label, String value, VoidCallback onTap) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: InputDecorator(
        decoration: InputDecoration(labelText: label),
        child: Text(value, style: const TextStyle(fontWeight: FontWeight.w600)),
      ),
    );
  }
}
